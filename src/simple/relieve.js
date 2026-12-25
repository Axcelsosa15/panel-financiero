/**
 * Fondo Relieve del modo diario: curvas de nivel en hojas apiladas, con una luz
 * que sigue la hora del día, sombra y una capa lejana, que se mueven despacio.
 * Lo dibuja la GPU en un lienzo fijo detrás de todo (ADR-003). Preferencia de
 * este dispositivo; nunca toca el hogar. Mientras hay dibujo, marca
 * <html data-relieve="on"> y relieve.css destapa el lienzo; si no se puede
 * dibujar, no se marca nada y queda el fondo de siempre.
 */
export const RELIEVE_KEY = "panel-financiero-fondo";

/**
 * Apagado de inicio: solo «relieve» lo enciende. Desde el 25 dic 2026 el panel tiene
 * un solo aspecto por defecto, y Relieve es uno de los aspectos de la sección Clásico.
 * Quien ya lo había encendido a mano lo conserva.
 */
export function relieveActivo(storage = globalThis.localStorage) {
  try { return storage.getItem(RELIEVE_KEY) === "relieve"; } catch { return false; }
}

export function guardarRelieve(activo, storage = globalThis.localStorage) {
  try { storage.setItem(RELIEVE_KEY, activo ? "relieve" : "liso"); } catch { /* Sin almacenamiento: dura solo esta visita. */ }
}

/** Las curvas avanzan unos 3 px por segundo: a 20 cuadros no se nota el paso y la GPU trabaja menos. */
export const CUADROS_POR_SEGUNDO = 20;
/**
 * Mientras deslizas o tocas la pantalla, el fondo no se redibuja: la GPU y el
 * compositor quedan libres para el desplazamiento a 120 Hz. Las curvas avanzan
 * ~3 px por segundo, así que la pausa no se ve, y al soltar siguen donde iban.
 * Se reanuda este rato después del último movimiento.
 */
export const PAUSA_AL_MOVER_MS = 250;
/** Un iPhone Pro Max entero a 3x. En monitores más grandes baja la escala, no la fluidez. */
const PIXELES_MAX = 3_700_000;

/** Tamaño del lienzo en píxeles reales para una ventana dada. */
export function tamanoLienzo(ancho, alto, densidad) {
  const escala = Math.min(densidad || 1, 3, Math.sqrt(PIXELES_MAX / Math.max(1, ancho * alto)));
  return { ancho: Math.max(1, Math.floor(ancho * escala)), alto: Math.max(1, Math.floor(alto * escala)), escala };
}

/** La luna: arriba, un poco a la derecha (20°). */
const LUNA = 0.35;
const suave = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/**
 * La luz sigue la hora de este dispositivo: sale por la izquierda, al mediodía
 * viene de arriba y alta, y cae por la derecha con sombras largas. De noche, luna
 * fija arriba, un poco a la derecha, y un tono más frío. `x, y`: hacia dónde está la luz en
 * pantalla (y hacia abajo); `z`: su altura; `largo`: px CSS de sombra.
 */
export function luzDeLaHora(fecha = new Date()) {
  const h = fecha.getHours() + fecha.getMinutes() / 60;
  const u = Math.min(1, Math.max(0, (h - 6.5) / 13));
  const alto = Math.sin(Math.PI * u);
  const giro = (u * 2 - 1) * 1.25; // ±72°
  const noche = 1 - suave(6, 7, h) + suave(19, 20, h);
  // Se mezclan ángulos, no vectores: al amanecer la luz gira sin dar saltos.
  const angulo = (1 - noche) * giro + noche * LUNA;
  return {
    x: Math.sin(angulo),
    y: -Math.cos(angulo),
    z: (1 - noche) * (0.6 + 0.8 * alto) + noche * 1.0,
    largo: (1 - noche) * (20 - 10 * alto) + noche * 14,
    noche,
  };
}

const VERTICES = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const TRAZO = `#version 300 es
precision highp float;
uniform vec2 lienzo;
uniform float escala, t, largo, noche;
/* xy: hacia dónde está la luz en pantalla (y hacia abajo); z: su altura. */
uniform vec3 luz;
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
/* Capa lejana: tres octavas, manchas grandes de color. */
float lejos(vec2 p) {
  float suma = 0.0, peso = 0.5;
  for (int i = 0; i < 3; i++) {
    suma += peso * ruido(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    peso *= 0.5;
  }
  return suma;
}
/* 1 sobre la curva, 0 lejos; el grosor sigue a la pendiente para que no engorde en lo plano. */
float curva(float nivel, float grosor) {
  return 1.0 - smoothstep(0.0, grosor + 0.001, abs(fract(nivel - 0.5) - 0.5));
}

const vec3 TINTA = vec3(0.13, 0.31, 0.24);
/* Curvas maestras: cada una es el borde de una hoja de papel. */
const float NIVELES = 6.8;
/* Luma mínima: con la veladura, el gris pequeño nunca baja de 4.5:1 (lo mide verify-relieve-browser.mjs). */
const float PISO = 0.58;

void main() {
  vec2 p = vec2(gl_FragCoord.x, lienzo.y - gl_FragCoord.y) / escala / 390.0;
  vec2 q = p * 1.5 + vec2(t * 0.012, -t * 0.008);
  float z = altura(q + 0.35 * altura(q * 1.3 + t * 0.02));
  // Cuánto sube z por píxel CSS, en pantalla.
  vec2 g = vec2(dFdx(z), -dFdy(z)) * escala;
  float pendiente = length(g);
  z += 0.02 * sin(t * 0.2);
  // Lo de arriba queda más lejos: más bruma y trazos más suaves.
  float bruma = smoothstep(0.45, 1.0, gl_FragCoord.y / lienzo.y);
  float cerca = 1.0 - 0.4 * bruma;

  vec3 c = mix(vec3(0.953, 0.957, 0.937), vec3(0.827, 0.910, 0.769), smoothstep(0.35, 0.70, z) * 0.85);
  c = mix(c, vec3(0.810, 0.900, 0.882), smoothstep(0.42, 0.20, z) * 0.9);
  // La capa lejana va a otro paso y en otra dirección: paralaje.
  c = mix(c, vec3(0.945, 0.898, 0.753), smoothstep(0.55, 0.80, lejos(p * 0.9 + vec2(7.0 - t * 0.003, 7.0 + t * 0.005))) * 0.6);

  // Luz rasante sobre las laderas.
  vec3 normal = normalize(vec3(-g * 60.0, 1.0));
  vec3 rayo = normalize(luz);
  c *= 1.0 + clamp(dot(normal, rayo) - rayo.z, -0.5, 0.5) * 0.2;

  // Hojas apiladas: cada nivel un poco más claro, sombra suave de la hoja de
  // arriba (más larga con la luz baja) y un filo de luz de 1.6 px donde la
  // hoja mira a la luz.
  float nivel = z * NIVELES;
  float fz = fract(nivel);
  float sube = dot(g, luz.xy) * NIVELES;
  float s = sube * largo;
  float b = -sube * 1.6;
  float sombra = s > 1e-4 ? clamp((s - (1.0 - fz)) / s, 0.0, 1.0) : 0.0;
  float filo = b > 1e-4 ? clamp((b - fz) / b, 0.0, 1.0) : 0.0;
  c *= 1.0 + 0.012 * (floor(nivel) - 3.0);
  c *= 1.0 - (0.30 - 0.07 * luz.z) * sombra * sombra * cerca;
  c = mix(c, vec3(1.0, 0.997, 0.985), filo * 0.75 * cerca);

  float tinta = curva(z * 34.0, pendiente * 37.4) * 0.15 * cerca + curva(nivel, pendiente * 11.6) * 0.20 * (1.0 - 0.3 * bruma);
  c = mix(c, TINTA, tinta);
  c = mix(c, vec3(0.975, 0.978, 0.965), bruma * 0.08);
  // De noche, luz de luna: un poco más fría, igual de clara.
  c = mix(c, c * vec3(0.97, 0.99, 1.035), noche);
  c *= max(1.0, PISO / dot(c, vec3(0.299, 0.587, 0.114)));
  // Medio paso de color al azar: sin franjas en los degradados.
  c += (azar(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(c, 1.0);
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
  return Object.fromEntries(["lienzo", "escala", "t", "luz", "largo", "noche"].map((n) => [n, gl.getUniformLocation(programa, n)]));
}

const GESTOS = ["scroll", "wheel", "touchstart", "touchmove"];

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
  let luz = luzDeLaHora();
  let reloj = 0;
  let ultimo = null;
  let espera = 0;
  let cuadro = 0;
  let moviendo = false;
  let reanudar = 0;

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
    gl.uniform3f(datos.luz, luz.x, luz.y, luz.z);
    gl.uniform1f(datos.largo, luz.largo);
    gl.uniform1f(datos.noche, luz.noche);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function parar() {
    clearTimeout(espera);
    clearInterval(reloj);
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
  /** La luz cambia con la hora: se lee una vez por minuto, y las tarjetas proyectan su sombra al mismo lado. */
  function mirarReloj() {
    luz = luzDeLaHora();
    const paso = luz.largo / 12;
    raiz.style.setProperty("--relieve-sx", `${(-luz.x * 8 * paso).toFixed(1)}px`);
    raiz.style.setProperty("--relieve-sy", `${(-luz.y * 8 * paso).toFixed(1)}px`);
  }
  function seguir() {
    parar();
    if (!datos || document.hidden) return;
    if (moviendo) return; // Vuelve solo al terminar el gesto (alMover).
    mirarReloj();
    reloj = setInterval(() => { mirarReloj(); if (quieto.matches) pintar(); }, 60_000);
    if (quieto.matches) pintar();
    else cuadro = requestAnimationFrame(paso);
  }
  /** Deslizar, rueda o dedo en pantalla: pausa ahora y reanuda al quedar quieto. */
  function alMover() {
    // Sin animación (Reducir movimiento, más contraste) no hay bucle que parar.
    if (quieto.matches || !datos) return;
    clearTimeout(reanudar);
    reanudar = setTimeout(() => { moviendo = false; seguir(); }, PAUSA_AL_MOVER_MS);
    if (moviendo) return;
    moviendo = true;
    clearTimeout(espera);
    cancelAnimationFrame(cuadro);
    // Al volver, sigue donde iba: el tiempo de la pausa no cuenta.
    ultimo = null;
  }
  /** Las barras de Safari cambian el alto al deslizar: no se redibuja a mitad del gesto. */
  function alCambiarTamano() { if (!moviendo) pintar(); }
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
  window.addEventListener("resize", alCambiarTamano);
  quieto.addEventListener("change", seguir);
  // capture: también los paneles que se deslizan por dentro (listas, hojas).
  const gesto = { capture: true, passive: true };
  for (const tipo of GESTOS) window.addEventListener(tipo, alMover, gesto);
  pintar();
  raiz.dataset.relieve = "on";
  avisar(true);
  seguir();

  return () => {
    parar();
    canvas.removeEventListener("webglcontextlost", alPerder);
    canvas.removeEventListener("webglcontextrestored", alVolver);
    document.removeEventListener("visibilitychange", seguir);
    window.removeEventListener("resize", alCambiarTamano);
    quieto.removeEventListener("change", seguir);
    for (const tipo of GESTOS) window.removeEventListener(tipo, alMover, gesto);
    clearTimeout(reanudar);
    delete raiz.dataset.relieve;
    raiz.style.removeProperty("--relieve-sx");
    raiz.style.removeProperty("--relieve-sy");
    datos = null;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
