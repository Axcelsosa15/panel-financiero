/**
 * Sprint I (30 dic 2026) · AUD-082 (PF-AUDIT-017): si una acción falla al
 * guardar y otra ya esperaba en la cola, el aviso del fallo se muestra igual.
 * Se arma save() como App.jsx, con la cola y el aviso reales.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { createSaveQueue } from "../src/saveQueue.js";
import { createSaveNotice } from "../src/saveNotice.js";

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function armar() {
  const mostrados = [];
  let visible = "";
  const setError = (m) => { visible = m; if (m) mostrados.push(m); };
  const inline = (e) => e?.inline === true;
  const queue = createSaveQueue();
  const notice = createSaveNotice(setError, inline);
  const save = (action) => queue.run(async () => {
    notice.start();
    try { return await action(); } catch (e) { notice.fail(e); throw e; }
  });
  return { save, mostrados, visible: () => visible };
}

// La primera falla y la segunda ya estaba en cola y se guarda bien.
{
  const { save, mostrados, visible } = armar();
  const a = save(async () => { throw new Error("El almacenamiento del navegador está lleno."); }).catch(() => {});
  const b = save(async () => "ok");
  await Promise.all([a, b]);
  await esperar(10);
  assert.deepEqual(mostrados, ["El almacenamiento del navegador está lleno."]);
  assert.equal(visible(), "El almacenamiento del navegador está lleno.", "el aviso sigue tras la segunda");
  // La persona hace otra cosa después de verlo: el aviso se va.
  await save(async () => "ok");
  assert.equal(visible(), "");
}
// Con una sola acción, igual que antes.
{
  const { save, mostrados } = armar();
  await save(async () => { throw new Error("solo"); }).catch(() => {});
  await esperar(10);
  assert.deepEqual(mostrados, ["solo"]);
}
// Un error en línea (el editor lo muestra) no se repite arriba.
{
  const { save, mostrados } = armar();
  await save(async () => { throw Object.assign(new Error("en línea"), { inline: true }); }).catch(() => {});
  await esperar(10);
  assert.deepEqual(mostrados, []);
}
// App.jsx usa este aviso y no vuelve a filtrar por la última acción.
const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
assert.match(app, /createSaveNotice\(setError,isInlineError\)/);
assert.doesNotMatch(app, /saveGeneration/);
console.log("PASS sprint1 error al guardar: no se pierde con otra acción en la cola");
