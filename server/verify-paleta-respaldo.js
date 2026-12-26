/**
 * Unit checks: la paleta de comandos conoce «Descargar respaldo (JSON)».
 *
 * La descarga ya existía como módulo (`downloadHouseholdJson` en
 * `src/downloadBackup.js`) pero solo se llegaba a ella por el botón de
 * Tus datos: `App.jsx` no pasaba ningún callback a la paleta. Aquí se fija
 * que, con callback, la paleta ofrece el ítem en «Acciones» y su `run` es
 * ese callback (la función existente, sin duplicarla); sin callback, el
 * ítem no aparece. Y que el cableado App → CommandPalette sigue presente.
 */
import { readFileSync } from "node:fs";
import { buscaDescargaRespaldo } from "../src/simple/buscadorAcciones.js";
import { buildCommandItems, filterCommandItems } from "../src/commandItems.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

let llamadas = 0;
const onDownloadBackup = () => {
  llamadas += 1;
};

const conRespaldo = buildCommandItems({ state: null, route: "/panorama", onDownloadBackup });
const item = conRespaldo.find((entry) => entry.id === "action:backup");
check("con callback aparece el ítem", Boolean(item), true);
check("grupo del ítem", item?.group, "Acciones");
check("etiqueta del ítem", item?.label, "Descargar respaldo (JSON)");
check("pista del ítem", item?.hint, "Copia de tus datos");
check("run es el callback recibido", item?.run === onDownloadBackup, true);
item?.run();
check("run ejecuta el callback una vez", llamadas, 1);

const sinRespaldo = buildCommandItems({ state: null, route: "/panorama" });
check("sin callback no aparece", sinRespaldo.some((entry) => entry.id === "action:backup"), false);

check(
  "el filtro encuentra «respaldo»",
  filterCommandItems(conRespaldo, "respaldo").some((entry) => entry.id === "action:backup"),
  true,
);
check(
  "el filtro encuentra «copia»",
  filterCommandItems(conRespaldo, "copia").some((entry) => entry.id === "action:backup"),
  true,
);
check(
  "el filtro encuentra «backup»",
  filterCommandItems(conRespaldo, "backup").some((entry) => entry.id === "action:backup"),
  true,
);

// El cableado completo: App importa la descarga existente y la pasa a la
// paleta; la paleta la reenvía a buildCommandItems. Sin esto, el ítem
// nunca llega a la pantalla aunque commandItems lo sepa construir.
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
check("App importa downloadHouseholdJson", app.includes('from "./downloadBackup"'), true);
check("App pasa onDownloadBackup a la paleta", app.match(/onDownloadBackup=\{state \? downloadBackup : null\}/g)?.length === 2, true);
const palette = readFileSync(new URL("../src/CommandPalette.jsx", import.meta.url), "utf8");
check("CommandPalette reenvía onDownloadBackup", palette.includes("onDownloadBackup,"), true);

for (const q of ["respaldo", "Descargar respaldo", "backup", "exportar JSON", "descargar mi copia"]) check("consulta de descarga: "+q,buscaDescargaRespaldo(q),true);
for (const q of ["restaurar respaldo", "borrar respaldo", "importar JSON", "excel", "pagar 10"]) check("no confundir acción: "+q,buscaDescargaRespaldo(q),false);
const simple = readFileSync(new URL("../src/simple/SimpleApp.jsx",import.meta.url),"utf8");
check("Buscador recibe la acción sin duplicar exportación",simple.includes("onDownloadBackup={onDownloadBackup}"),true);

if (failures.length) {
  console.error("\nPaleta/respaldo checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll paleta/respaldo checks passed.");
