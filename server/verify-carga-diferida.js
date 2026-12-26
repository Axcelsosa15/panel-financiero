/**
 * Carga diferida de las páginas del modo completo: el arranque solo debe
 * descargar el cascarón y el modo simple. Si alguien vuelve a importar una
 * página de `src/pages/` de forma estática en App.jsx, el JS inicial crece
 * otra vez en silencio y esta suite lo caza.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

const PAGINAS = [
  "Resumen", "Detalle", "Mes", "Semana", "Dia", "Deudas", "Paycheck",
  "Presupuesto", "Categorias", "Proximos", "FinancialMap", "Simulador",
  "Anual", "Ayuda", "Ajustes", "Cuentas", "PropFirms", "Equity", "Balance",
  "Etapas", "CentroAvisos",
];
for (const name of PAGINAS) {
  assert.ok(
    new RegExp(`const ${name} = lazy\\(\\(\\) => import\\(`).test(app),
    `${name} debe cargarse con React.lazy en App.jsx`,
  );
  assert.ok(
    !new RegExp(`^import ${name} from`, "m").test(app),
    `${name} no debe importarse de forma estática en App.jsx`,
  );
}
assert.match(app, /<Suspense fallback=\{<LoadingSkeleton animated=\{false\} \/>\}>/, "la página diferida necesita Suspense con el esqueleto de carga");
assert.ok(
  (app.match(/<Suspense fallback=\{<LoadingSkeleton animated=\{false\} \/>\}>/g) || []).length >= 2,
  "hacen falta dos Suspense: la página del panel completo y la página clásica dentro del marco simple (legacy)",
);
assert.match(app, /pageReady = Boolean\(state\) && \(!deferred \|\| committedRoute === route\)/);
assert.equal((app.match(/<DeferredPageReady route=\{route\} onReady=\{setCommittedRoute\} \/>/g)||[]).length,2);
assert.match(app, /^import SimpleApp from "\.\/simple\/SimpleApp";$/m, "el modo simple sigue estático: es la carga inicial");

console.log(`✓ verify-carga-diferida en verde: ${PAGINAS.length} páginas del modo completo bajo React.lazy.`);
