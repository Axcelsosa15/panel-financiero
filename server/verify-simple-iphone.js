/**
 * Modo simple en el iPhone: dos fallos vistos en capturas del 19 dic 2026.
 *
 *  - Fecha y hora se salían de su columna: Safari impone a los campos
 *    date/time un ancho mínimo propio. Deben llevar appearance: none,
 *    min-width: 0 y max-width: 100%, y las rejillas que los contienen
 *    (Fecha/Hora de Anotar, filas de «Registrar varios gastos») columnas
 *    minmax(0, 1fr) para poder encogerse.
 *  - El botón tocado quedaba negro e ilegible: el `button:hover` global del
 *    panel completo (verde casi negro) ganaba a los botones claros del modo
 *    simple, cuyo texto es tinta oscura, y en el iPhone el :hover se queda
 *    pegado tras tocar. El modo simple anula ese fondo y cada botón claro
 *    (chip, ghost, «Añadir detalles», teclado) tiene su hover claro; el chip
 *    activo sigue lima y el botón + de abajo sigue verde.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js: fija las
 * reglas CSS que sostienen lo anterior.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/simple/simple.css", import.meta.url), "utf8");
const ok = (label) => console.log(`ok  ${label}`);

const rule = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(match, `falta la regla ${selector} en simple.css`);
  return match[1];
};

// --- Fecha y hora caben en su columna -------------------------------------
const dateTime = rule('.simple input[type="date"]:not(.s-legacy *),\n.simple input[type="time"]:not(.s-legacy *)');
assert.match(dateTime, /-webkit-appearance:\s*none/, "fecha/hora sin -webkit-appearance: none: Safari les impone su ancho mínimo");
assert.match(dateTime, /(?<!-webkit-)appearance:\s*none/, "fecha/hora sin appearance: none");
assert.match(dateTime, /min-width:\s*0/, "fecha/hora sin min-width: 0 no se encogen");
assert.match(dateTime, /max-width:\s*100%/, "fecha/hora sin max-width: 100% se salen de la tarjeta");
ok("fecha y hora del modo simple obedecen el ancho de su columna en Safari");

assert.match(rule(".s-field"), /min-width:\s*0/, ".s-field sin min-width: 0 empuja la rejilla Fecha/Hora");
assert.match(rule(".s-field"), /grid-template-columns:\s*minmax\(0,\s*1fr\)/, ".s-field debe poder encoger su columna");
assert.match(css, /\.s-capture-datetime \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/, "Fecha/Hora deben ser dos columnas que se encogen");
assert.match(css, /grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) 36px/, "la fila de varios gastos debe encoger monto y fecha en el teléfono");
ok("las rejillas de Fecha/Hora y de varios gastos se encogen en el teléfono");

// --- Ningún botón claro se pone negro al tocarlo ---------------------------
assert.match(
  rule(".simple :where(button:not(.s-legacy *)):hover"),
  /background-color:\s*transparent/,
  "falta anular el button:hover global dentro del modo simple",
);
for (const selector of [
  ".s-chip:hover:not(:disabled):not(.is-on)",
  ".s-ghost:hover:not(:disabled)",
  ".s-details-toggle:hover",
  ".s-keypad button:hover:not(:active)",
]) {
  assert.match(rule(selector), /background:\s*#[0-9a-f]{6}/i, `${selector} debe tener un hover claro propio`);
}
assert.match(rule(".s-chip.is-on:hover:not(:disabled)"), /background:\s*var\(--s-lime\)/, "el chip activo debe seguir lima al tocarlo");
assert.match(rule(".simple .s-flows-bottom .s-bottom-add:hover"), /background:\s*var\(--s-green-2\)/, "el botón + debe seguir verde al tocarlo");
ok("ningún botón del modo simple queda negro e ilegible tras tocarlo en el iPhone");

// --- El teclado se lee tras tocarlo (captura del 19 dic, 11:42 PM) ---------
// La tecla ⌫ quedaba blanca sobre fondo claro: designSystem.css pinta de
// blanco el texto de todo botón sin clase en :hover y ganaba el empate de
// especificidad porque va después en el paquete.
assert.match(
  rule(".simple button:not(.s-legacy *):not(.s-primary):not(.s-bottom-add):not(.is-on):not(.s-undo *):hover"),
  /color:\s*inherit/,
  "falta anular el color blanco de button:not([class]):hover dentro del modo simple",
);
assert.match(rule(".s-keypad button"), /color:\s*var\(--s-ink\)/, "las teclas deben llevar tinta oscura propia");
assert.match(rule(".s-keypad button:active"), /color:\s*var\(--s-lime-ink\)/, "la tecla presionada debe leerse sobre el lima");
const gastoRapido = readFileSync(new URL("../src/simple/GastoRapido.jsx", import.meta.url), "utf8");
assert.match(gastoRapido, /key === "⌫" \? \(/, "la tecla de borrar debe ser un ícono SVG, no el glifo ⌫ que Safari pintaba blanco");
assert.match(gastoRapido, /stroke="currentColor"/, "el ícono de borrar debe tomar el color de la tecla");
ok("el teclado de Gasto rápido se lee antes y después de tocarlo");

// --- La hoja reorganizada: monto y teclado juntos arriba -------------------
const order = [
  'className="s-amount"',
  'className="s-keypad"',
  'className="s-field s-quick-cats"',
  "{askMood ? (",
  'aria-label="Estado del movimiento"',
  "<TxnAccountField",
  'className="s-details-toggle"',
  'className="s-primary s-wide"',
].map((marker) => gastoRapido.indexOf(marker));
assert.ok(order.every((pos) => pos >= 0), "falta una pieza de la hoja de Gasto rápido");
assert.deepEqual([...order].sort((a, b) => a - b), order, "el orden debe ser monto, teclado, categoría, emoción, estado, cuenta, detalles y guardar");
// L2-3 (25 dic 2026): Patrones y Retos viven de la emoción, así que va a la
// vista debajo de Categoría y fuera de «Añadir detalles». Sale una sola vez.
assert.equal(gastoRapido.split("¿Cómo te sentías?").length - 1, 1, "la emoción se pregunta una sola vez");
assert.ok(
  gastoRapido.indexOf("¿Cómo te sentías?") > gastoRapido.indexOf("{askMood ? (") &&
    gastoRapido.indexOf("¿Cómo te sentías?") < gastoRapido.indexOf('aria-label="Estado del movimiento"'),
  "la emoción va a la vista, debajo de Categoría y solo cuando askMood",
);
assert.match(rule(".s-quick > .s-primary"), /position:\s*sticky/, "guardar debe quedar pegado abajo de la hoja");
ok("la hoja va monto → teclado → categoría → emoción → estado → cuenta → detalles → guardar pegado");

// --- Inicio («Abriendo tu panel…») con marca y espera visible --------------
const login = readFileSync(new URL("../src/sync/LoginPage.jsx", import.meta.url), "utf8");
assert.match(login, /s-login-mark/, "la entrada debe mostrar la marca P. como la cabecera");
assert.match(login, /s-login-dots/, "la espera de «Abriendo tu panel…» debe verse en movimiento");
assert.match(rule(".s-login-mark"), /background:\s*var\(--s-green\)/, "la marca de entrada debe ser verde como el logo");
assert.match(css, /@keyframes s-login-dot/, "faltan los puntos animados de la espera");
assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.s-login-dots i \{ animation: none/, "la espera debe respetar reduced-motion");
ok("el inicio muestra la marca y una espera visible sin marear");

// --- Calidad en el teléfono -------------------------------------------------
assert.match(css, /mask-image: linear-gradient\(90deg, #000 calc\(100% - 30px\), transparent\)/, "las pestañas deben desvanecerse a la derecha para avisar que hay más");
assert.match(css, /padding-bottom: calc\(96px \+ env\(safe-area-inset-bottom\)\)/, "el contenido debe librar la barra inferior y el safe-area");
assert.match(rule(".s-icon"), /width:\s*40px/, "los botones de ícono deben poder tocarse (40px)");
assert.match(rule(".s-chip"), /min-height:\s*44px/, "los chips deben poder tocarse (44px)");
assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.simple \*/, "el modo simple debe respetar reduced-motion en todo");
ok("pestañas con aviso de scroll, toques cómodos y reduced-motion");

// --- Segunda ronda: ningún toque principal bajo 40px ------------------------
assert.match(rule(".s-logo"), /width:\s*44px/, "el logo debe poder tocarse (44px)");
assert.match(css, /\.s-seg a,\n\.s-seg button \{[^}]*min-height:\s*44px/, "las pestañas deben poder tocarse (44px)");
assert.match(rule(".s-conexion"), /min-height:\s*44px/, "las conexiones deben poder tocarse (44px)");
assert.match(rule(".s-link"), /min-height:\s*44px/, "los enlaces de acción deben poder tocarse (44px)");
ok("logo, pestañas, conexiones y enlaces con toque cómodo");

// --- Tercera ronda: letra chica legible -------------------------------------
assert.ok(!/font-size:\s*0\.72rem/.test(css), "ningún texto del modo simple por debajo de 0.78rem");
assert.match(css, /\.day-clock-left \{ font-size: 0\.8rem/, "la cuenta regresiva del cierre debe leerse (0.8rem)");
// La etiqueta unificada de tarjeta (aspecto.css) no puede bajar de la base
// .s-eyebrow de simple.css (0.8rem): a 0.78rem medía 12.48px en el iPhone,
// bajo el piso de 12.5px que el resto del modo simple ya respeta.
const aspecto = readFileSync(new URL("../src/simple/aspecto.css", import.meta.url), "utf8");
assert.match(aspecto, /\.s-card \.s-eyebrow \{\s+font-size: 0\.8rem;/, "la etiqueta unificada de tarjeta debe ir a 0.8rem como la base");
ok("sin letra por debajo de 0.78rem en el modo simple");

// --- Movimiento reducido: las hojas genéricas tampoco se animan -------------
// La hoja rápida (quickSheet.css) ya apaga su animación con movimiento
// reducido; las demás hojas de simple.css (búsqueda y compañía) deben hacer
// lo mismo: medido en el navegador, la hoja de búsqueda entraba con
// «s-hoja-asoma» también con reduced-motion activo.
const reduceBlocks = css.match(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\{[^}]*\}[^}]*\}/g) || [];
assert.ok(
  reduceBlocks.some((b) => b.includes(".s-sheet") && b.includes("animation: none")),
  "las hojas del modo simple deben quedarse quietas con movimiento reducido",
);
ok("hojas quietas con movimiento reducido");

// --- Cuarta ronda: casillas y campos del marco ------------------------------
assert.match(css, /\.simple input\[type="checkbox"\] \{[^}]*width:\s*20px/, "las casillas deben poder tocarse (20px)");
assert.match(css, /\.simple \.s-legacy \.pw-jump \{ min-height:\s*44px/, "«Ir a panel…» debe poder tocarse (44px)");
assert.match(css, /\.simple \.s-legacy \.pw-actions button \{[^}]*min-height:\s*44px/, "«Personalizar layout» debe poder tocarse (44px)");
assert.match(css, /\.s-conexiones-label \{ font-size: 0\.8rem/, "CONEXIONES debe leerse (0.8rem)");
assert.match(css, /\.s-flows-bottom a \{ font-size: 0\.8rem/, "la barra inferior debe leerse (0.8rem)");
assert.match(css, /conexiones-search input \{ min-height:\s*44px/, "buscar atajo debe poder tocarse (44px)");
ok("casillas y campos del marco con tamaño de dedo");

// --- Héroe: el sobrante y los ajustes ocupan todo el ancho ------------------
// La rejilla del ritmo (.s-hero-ritmo) es de dos columnas para las cifras de
// día y semana. La nota ya cruzaba completa (grid-column: 1 / -1), pero el
// sobrante y «Ajustes del ritmo» caían en celdas sueltas: la frase quedaba
// aplastada en media columna (152 de 362px medidos a 390) junto al enlace.
assert.match(rule(".s-hero-ritmo-nota"), /grid-column:\s*1 \/ -1/, "la nota del ritmo debe cruzar la rejilla completa");
assert.match(rule(".s-hero-sobrante"), /grid-column:\s*1 \/ -1/, "el sobrante debe cruzar la rejilla completa, no media columna");
assert.match(rule(".s-control-ajustes"), /grid-column:\s*1 \/ -1/, "los ajustes del ritmo deben cruzar la rejilla completa, no media columna");
ok("sobrante y ajustes del héroe a ancho completo, como la nota del ritmo");

// --- Safari no parte títulos que caben en una línea -----------------------
// En WebKit, text-wrap: balance/pretty partía en dos líneas títulos y frases
// cortas con sitio de sobra («Para / gastar»). Solo en Safari se vuelve al
// corte normal: Chrome conserva el equilibrio.
const ds = readFileSync(new URL("../src/designSystem.css", import.meta.url), "utf8");
const webkitGuard = /@supports \(-webkit-backdrop-filter: none\) or \(-webkit-touch-callout: none\) \{\s*([^{]+)\{\s*text-wrap: wrap;/.exec(ds);
assert.ok(webkitGuard, "designSystem.css debe volver a text-wrap: wrap en Safari");
for (const sel of [":where(h1, h2, h3, h4, p)", ".simple .s-cat-comparacion strong", ".simple .pf-hoy-notice-copy"]) {
  assert.ok(webkitGuard[1].includes(sel), `en Safari ${sel} debe volver al corte normal`);
}
assert.ok(ds.indexOf("@supports (-webkit-backdrop-filter") > ds.indexOf(":where(p) { text-wrap: pretty; }"), "la excepción de Safari va después de la regla general");
ok("en Safari los títulos y frases cortas no se parten en dos líneas");

// --- Toques de 44 px que Safari medía en 36-43 (30 dic 2026) ---------------
const readCss = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
assert.match(rule(".simple .s-icon-btn"), /width:\s*44px;[\s\S]*height:\s*44px/, "las flechas de mes, semana y día deben medir 44 px");
assert.match(css, /\.panorama-header-actions \.workspace-button \{[^}]*min-height:\s*44px/, "los botones de arriba de Herramientas deben medir 44 px");
assert.match(css, /\.s-senal-links a \{[^}]*min-width:\s*44px/, "«Anual» y otros enlaces cortos de Señales deben medir 44 px de ancho");
assert.match(readCss("../src/pages/patrimonio.css"), /padding-block:\s*14px;\s*margin-block:\s*-14px;\s*min-width:\s*44px;/, "los enlaces de Patrimonio deben llegar a 44 px sin mover el texto");
assert.match(readCss("../src/pages/etapas.css"), /\.etapas-list \.etapas-criteria a, \.etapas-list \.etapas-stage-action a \{ min-height: 44px; \}/, "«Revisar» y «Abrir» de Etapas deben medir 44 px");
assert.match(readCss("../src/pages/ayuda.css"), /\.tower\.ayuda-tower ul a \{ min-width: 44px; \}/, "los enlaces de una palabra de la Guía deben medir 44 px de ancho");
ok("flechas, Herramientas, Señales, Patrimonio, Etapas y Guía con toques de 44 px");

console.log("\n✓ verify-simple-iphone en verde.");
