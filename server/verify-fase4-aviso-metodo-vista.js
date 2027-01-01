/**
 * PF-AUDIT-103 (resto): borrar un método de pago que usa una vista guardada
 * no avisaba de la vista. Si el método solo lo usaba una vista, Categorías
 * decía «Sin usar todavía» y «No se encontraron referencias». Ahora el uso
 * cuenta las vistas guardadas y el aviso de borrar las nombra y dice que no
 * cambian (siguen leyendo el método de cada movimiento).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vistasConMetodo } from "../src/categoriasStats.js";

let n = 0;
const vista = (id, name, filter) => ({ id, name, filter: { query: "", sectionId: "all", accountId: "all", method: "all", paid: "all", avisos: "all", ...filter } });
const state = {
  settings: {
    ledgerViews: [
      vista(1, "Solo Visa", { method: "Visa" }),
      vista(2, "Visa y comida", { method: "Visa", query: "comida" }),
      vista(3, "Sin método", { method: "none" }),
      vista(5, "Método llamado none", { method: "none", methodLiteral: true }),
      vista(4, "Efectivo", { method: "Efectivo" }),
    ],
  },
};

assert.deepEqual(vistasConMetodo(state, "Visa"), ["Solo Visa", "Visa y comida"], "las dos vistas de Visa");
assert.deepEqual(vistasConMetodo(state, " Visa "), ["Solo Visa", "Visa y comida"], "el nombre se compara sin espacios");
assert.deepEqual(vistasConMetodo(state, "visa"), [], "otro nombre (mayúsculas) no es el mismo método");
assert.deepEqual(vistasConMetodo(state, "none"), ["Método llamado none"], "un método llamado «none» no confunde el filtro «sin método»");
assert.deepEqual(vistasConMetodo({}, "Visa"), [], "sin vistas");
n += 5;

const fuente = readFileSync(new URL("../src/pages/Categorias.jsx", import.meta.url), "utf8");
assert.match(fuente, /vistasConMetodo\(state, category\.name\)/, "Categorías busca las vistas del método");
assert.match(fuente, /const used = categoryUseCount\(use\) > 0 \|\| vistas\.length > 0/, "un método usado solo por una vista cuenta como usado");
assert.match(fuente, /usageText\(use, vistas\)/, "el uso y el aviso mencionan las vistas");
assert.match(fuente, /\$\{enVistas\}/, "el aviso de borrar nombra las vistas");
n++;

console.log(`PASS fase4 aviso método en vista: ${n} casos (vistas del método, espacios, mayúsculas, literal, sin vistas, aviso de Categorías)`);
