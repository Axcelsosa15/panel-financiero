/** Lecturas de estados, sin exportar modelos ni generar copias. */
import { isBlankHousehold } from "../clientModel.js";
import { getStorage, isModelShape, STORAGE_KEY } from "../storageSafety.js";
import { readDailyCopiesStatus } from "../backupHistory.js";
import { BORRAR_KEY, hayCopiasDb, listarCopiasDelDia } from "../copiasDb.js";
import { estadoPush, suscripcionActual } from "../pushClient.js";
import { usuarioActualId } from "../sync/cloud.js";

/** @param {any} state @param {{client?:boolean, storage?:Storage}} [options] */
export function tieneDatosPorDentro(state, { client = true, storage } = {}) {
  if (!state) return null;
  if (!client) {
    if ((Array.isArray(state.ledger) && state.ledger.some(m => m?.transactions?.length)) ||
      state.accounts?.rows?.length || state.debts?.rows?.length || state.savings?.rows?.length ||
      state.journal?.total > 0 || state.budgetTotal > 0 || state.plans?.rows?.length) return true;
    return null;
  }
  try {
    const text = getStorage(storage)?.getItem(STORAGE_KEY);
    if (!text) return null;
    const model = JSON.parse(text);
    return isModelShape(model) ? !isBlankHousehold(model) : null;
  } catch { return null; }
}

/** @param {{storage?:Storage, hasDb?:()=>boolean, listDb?:()=>Promise<any[]>}} [options] */
export async function leerCopiasPorDentro({ storage, hasDb = hayCopiasDb, listDb = listarCopiasDelDia } = {}) {
  try {
    const store = getStorage(storage);
    if (!store || store.getItem(BORRAR_KEY)) return { copies: [], incomplete: true };
    const local = readDailyCopiesStatus({ storage });
    if (!hasDb()) return local;
    try {
      const copies = await listDb();
      if (store.getItem(BORRAR_KEY)) return { copies: [], incomplete: true };
      if (!Array.isArray(copies)) return { ...local, incomplete: true };
      return { copies: [...copies, ...local.copies], incomplete: local.incomplete };
    } catch { return { ...local, incomplete: true }; }
  } catch { return { copies: [], incomplete: true }; }
}

/** @param {{readPush?:()=>any, readSubscription?:()=>Promise<any>, readOwner?:()=>string|null, timeoutMs?:number}} [options] */
export async function leerPushPorDentro({ readPush = estadoPush, readSubscription = suscripcionActual, readOwner = usuarioActualId, timeoutMs = 3000 } = {}) {
  let timer;
  try {
    const push = readPush();
    const owner = readOwner();
    if (!push || typeof push !== "object") return null;
    if (push.soportado !== true || push.permiso !== "granted" || !owner || (push.esIOS && !push.instalado)) return { ...push, suscrito: null, conSesion: Boolean(owner) };
    const suscrito = await Promise.race([Promise.resolve().then(readSubscription).then(Boolean), new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); })]);
    if (owner !== readOwner()) return { ...push, suscrito: null, conSesion: Boolean(readOwner()) };
    return { ...push, suscrito, conSesion: Boolean(owner) };
  } catch {
    try { return { ...readPush(), suscrito: null, conSesion: Boolean(readOwner()) }; } catch { return null; }
  } finally { clearTimeout(timer); }
}
