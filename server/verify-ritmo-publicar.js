/**
 * Publicar el ritmo en Supabase (src/sync/ritmoSnapshotSync.js) con la red de
 * mentira: lo último que anotaste es lo que queda en la nube, aunque lo anotes
 * mientras lo anterior todavía se está subiendo.
 */
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { clientApi, seedToModel } from "../src/clientStore.js";
import { olvidarSnapshotPublicado, publicarSnapshotRitmo } from "../src/sync/ritmoSnapshotSync.js";

const local = new Map();
globalThis.localStorage = { getItem: (k) => local.get(k) ?? null, setItem: (k, v) => local.set(k, String(v)), removeItem: (k) => local.delete(k) };

const YO = "u1";
const turno = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Nube con una fila por persona. `aviso` es lo que tarda la función de avisos. */
function nube() {
  const n = { filas: {}, subidas: 0, avisos: 0, aviso: null, fallaLectura: false };
  n.cliente = {
    from: () => ({
      select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => (n.fallaLectura ? { error: { message: "sin red" } } : { data: n.filas[id] ?? null, error: null }) }) }),
      upsert: async (fila) => ((n.filas[fila.user_id] = fila), (n.subidas += 1), { error: null }),
    }),
    functions: { invoke: async () => { n.avisos += 1; await n.aviso; } },
  };
  n.gastadoHoy = (id = YO) => n.filas[id]?.snapshot.hoy.gastado;
  return n;
}

async function empezar() {
  olvidarSnapshotPublicado();
  await clientApi.importModel(seedToModel(initialData(new Date())), { replace: true });
  const antes = await clientApi.state();
  const mes = antes.activeMonth.id;
  return (amount) => clientApi.createTxn({ monthId: mes, week: 1, section: "variable", name: "Gasto QA", date: antes.today, amount });
}

const pruebas = {
  "dos gastos seguidos: la nube queda con los dos": async () => {
    const gastar = await empezar();
    const n = nube();
    let soltar;
    n.aviso = new Promise((resolve) => (soltar = resolve));
    await gastar(10);
    const primera = publicarSnapshotRitmo(n.cliente, YO);
    while (!n.avisos) await turno();
    assert.equal(n.gastadoHoy(), 10);
    await gastar(5);
    await publicarSnapshotRitmo(n.cliente, YO); // la primera sigue en marcha
    soltar();
    await primera;
    assert.equal(n.gastadoHoy(), 15);
    assert.equal(n.filas[YO].anterior.hoy.gastado, 10, "el cruce se mide desde lo anterior");
    assert.equal(n.avisos, 2);
  },
  "pedirlo varias veces sin cambios no sube de más": async () => {
    const gastar = await empezar();
    const n = nube();
    await gastar(10);
    await Promise.all([1, 2, 3, 4].map(() => publicarSnapshotRitmo(n.cliente, YO)));
    assert.equal(n.subidas, 1);
    assert.equal(n.avisos, 1);
  },
  "si sales a mitad, no se vuelve a publicar con tu cuenta": async () => {
    const gastar = await empezar();
    const n = nube();
    let soltar;
    n.aviso = new Promise((resolve) => (soltar = resolve));
    await gastar(10);
    const primera = publicarSnapshotRitmo(n.cliente, YO);
    while (!n.avisos) await turno();
    await gastar(5);
    await publicarSnapshotRitmo(n.cliente, YO);
    olvidarSnapshotPublicado(); // cerrar sesión
    soltar();
    await primera;
    assert.equal(n.subidas, 1);
  },
  "si entra otra persona a mitad, se publica en su fila y no en la tuya": async () => {
    const gastar = await empezar();
    const n = nube();
    let soltar;
    n.aviso = new Promise((resolve) => (soltar = resolve));
    await gastar(10);
    const primera = publicarSnapshotRitmo(n.cliente, YO);
    while (!n.avisos) await turno();
    olvidarSnapshotPublicado();
    await gastar(5);
    await publicarSnapshotRitmo(n.cliente, "u2");
    soltar();
    await primera;
    assert.equal(n.gastadoHoy(), 10);
    assert.equal(n.gastadoHoy("u2"), 15);
  },
  "sin red no revienta, y al volver se publica": async () => {
    const gastar = await empezar();
    const n = nube();
    await gastar(10);
    n.fallaLectura = true;
    assert.equal(await publicarSnapshotRitmo(n.cliente, YO), false);
    n.fallaLectura = false;
    assert.equal(await publicarSnapshotRitmo(n.cliente, YO), true);
    assert.equal(n.gastadoHoy(), 10);
  },
};

for (const [nombre, fn] of Object.entries(pruebas)) {
  try {
    await fn();
    console.log(`ok  ${nombre}`);
  } catch (error) {
    console.log(`FAIL ${nombre}: ${error.message}`);
    process.exitCode = 1;
  }
}
console.log(process.exitCode ? "\n✗ verify-ritmo-publicar falló" : "\n✓ verify-ritmo-publicar en verde");
