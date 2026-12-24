/**
 * Fondo Relieve del modo diario: curvas de nivel que se mueven despacio.
 * Lo dibuja la GPU en un lienzo fijo detrás de todo (ADR-003). Preferencia de
 * este dispositivo; nunca toca el hogar. Mientras hay dibujo, marca
 * <html data-relieve="on"> y relieve.css destapa el lienzo; si no se puede
 * dibujar, no se marca nada y queda el fondo de siempre.
 */
export const RELIEVE_KEY = "panel-financiero-fondo";

/** Encendido de inicio: solo «liso» lo apaga. */
export function relieveActivo(storage = globalThis.localStorage) {
  try { return storage.getItem(RELIEVE_KEY) !== "liso"; } catch { return true; }
}

export function guardarRelieve(activo, storage = globalThis.localStorage) {
  try { storage.setItem(RELIEVE_KEY, activo ? "relieve" : "liso"); } catch { /* Sin almacenamiento: dura solo esta visita. */ }
}

const CUADROS_POR_SEGUNDO = 24;
/** Un iPhone Pro Max entero a 3x. En monitores más grandes baja la escala, no la fluidez. */
const PIXELES_MAX = 3_700_000;

/** Tamaño del lienzo en píxeles reales para una ventana dada. */
export function tamanoLienzo(ancho, alto, densidad) {
  const escala = Math.min(densidad || 1, 3, Math.sqrt(PIXELES_MAX / Math.max(1, ancho * alto)));
  return { ancho: Math.max(1, Math.floor(ancho * escala)), alto: Math.max(1, Math.floor(alto * escala)), escala };
}

const VERTICES = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const TRAZO = `#version 300 es
precision highp float;
uniform vec2 lienzo;
uniform float escala, t;
out vec4 color;

float azar(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), f.x), f.y);
}
float altura(vec2 p) {
  float suma = 0.0, peso = 0.5;
  for (int i = 0; i < 4; i++) {
    suma += peso * ruido(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    peso *= 0.45;
  }
  return suma;
}
/* 1 sobre la curva, 0 lejos; el grosor sigue a la pendiente para que no engorde en lo plano. */
float curva(float nivel, float grosor) {
  return 1.0 - smoothstep(0.0, grosor + 0.001, abs(fract(nivel - 0.5) - 0.5));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, lienzo.y - gl_FragCoord.y) / escala / 390.0;
  vec2 q = p * 1.5 + vec2(t * 0.012, -t * 0.008);
  float z = altura(q + 0.35 * altura(q * 1.3 + t * 0.02));
  float pendiente = length(vec2(dFdx(z), dFdy(z))) * escala;
  z += 0.02 * sin(t * 0.2);

  vec3 c = mix(vec3(0.953, 0.957, 0.937), vec3(0.827, 0.910, 0.769), smoothstep(0.35, 0.70, z) * 0.85);
  c = mix(c, vec3(0.810, 0.900, 0.882), smoothstep(0.42, 0.20, z) * 0.9);
  c = mix(c, vec3(0.945, 0.898, 0.753), smoothstep(0.55, 0.80, altura(p * 1.1 + 7.0)) * 0.6);
  float tinta = curva(z * 34.0, pendiente * 37.4) * 0.20 + curva(z * 6.8, pendiente * 11.6) * 0.26;
  color = vec4(mix(c, vec3(0.13, 0.31, 0.24), tinta), 1.0);
}`;

/** Sin GPU el navegador igual dibuja, con la CPU: gastaría en cada cuadro y no lo dice por su cuenta. */
export function porSoftware(dibujante) {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(dibujante || "");
}

function dibujante(gl) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

function preparar(gl) {
  const programa = gl.createProgram();
  for (const [tipo, fuente] of [[gl.VERTEX_SHADER, VERTICES], [gl.FRAGMENT_SHADER, TRAZO]]) {
    const pieza = gl.createShader(tipo);
    gl.shaderSource(pieza, fuente);
    gl.compileShader(pieza);
    gl.attachShader(programa, pieza);
  }
  gl.bindAttribLocation(programa, 0, "a");
  gl.linkProgram(programa);
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) return null;
  gl.useProgram(programa);
  // Un triángulo que cubre toda la pantalla.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return Object.fromEntries(["lienzo", "escala", "t"].map((n) => [n, gl.getUniformLocation(programa, n)]));
}

/**
 * Empieza a dibujar en `canvas` y devuelve cómo soltarlo.
 * `avisar(bool)` dice si este dispositivo pudo dibujarlo.
 */
export function iniciarRelieve(canvas, avisar = () => {}) {
  const raiz = document.documentElement;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  let datos = gl && !porSoftware(dibujante(gl)) && preparar(gl);
  if (!datos) { avisar(false); return () => {}; }

  // Con más contraste el lienzo ni se ve (relieve.css): tampoco se anima.
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)");
  let t = 40;
  let ultimo = null;
  let espera = 0;
  let cuadro = 0;

  function pintar() {
    if (!datos) return;
    const { ancho, alto, escala } = tamanoLienzo(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    if (canvas.width !== ancho || canvas.height !== alto) {
      canvas.width = ancho;
      canvas.height = alto;
      gl.viewport(0, 0, ancho, alto);
    }
    gl.uniform2f(datos.lienzo, ancho, alto);
    gl.uniform1f(datos.escala, escala);
    gl.uniform1f(datos.t, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function parar() {
    clearTimeout(espera);
    cancelAnimationFrame(cuadro);
    ultimo = null;
  }
  function paso(ahora) {
    // Tras una pausa sigue donde iba, sin saltos.
    if (ultimo != null) t += Math.min(0.1, Math.max(0, ahora - ultimo) / 1000);
    ultimo = ahora;
    pintar();
    espera = setTimeout(() => { cuadro = requestAnimationFrame(paso); }, 1000 / CUADROS_POR_SEGUNDO - 8);
  }
  function seguir() {
    parar();
    if (!datos || document.hidden) return;
    if (quieto.matches) pintar();
    else cuadro = requestAnimationFrame(paso);
  }
  function alPerder(event) {
    event.preventDefault(); // Sin esto el navegador no lo devuelve.
    datos = null;
    parar();
    delete raiz.dataset.relieve;
  }
  function alVolver() {
    datos = preparar(gl);
    if (!datos) { avisar(false); return; }
    raiz.dataset.relieve = "on";
    seguir();
  }

  canvas.addEventListener("webglcontextlost", alPerder);
  canvas.addEventListener("webglcontextrestored", alVolver);
  document.addEventListener("visibilitychange", seguir);
  window.addEventListener("resize", pintar);
  quieto.addEventListener("change", seguir);
  pintar();
  raiz.dataset.relieve = "on";
  avisar(true);
  seguir();

  return () => {
    parar();
    canvas.removeEventListener("webglcontextlost", alPerder);
    canvas.removeEventListener("webglcontextrestored", alVolver);
    document.removeEventListener("visibilitychange", seguir);
    window.removeEventListener("resize", pintar);
    quieto.removeEventListener("change", seguir);
    delete raiz.dataset.relieve;
    datos = null;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
