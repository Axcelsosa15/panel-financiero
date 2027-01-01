/**
 * Escenario de Cheque compartido entre el diseño nuevo y el panel clásico.
 *
 * Lo que se repite cada cobro (cheque neto, neto por hora extra, gastos hasta
 * cobrar, gastos por semana y saldo mínimo) se guarda en los ajustes del hogar,
 * así que viaja con la nube: lo que escribes en una vista aparece en la otra y
 * en el móvil. El saldo de hoy, la fecha y las horas extra salen de tus datos
 * o cambian cada cobro, y se quedan en la pantalla.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { money } from "./format";
import { liquidCashToday, paycheckDefaults } from "./paycheck";
import { api } from "./api";
import { useDraftGuard } from "./draftGuard.js";
import { getStatus } from "./sync/cloud.js";
import { PAYCHECK_KEYS, paycheckAmount } from "../server/paycheckSettings.js";

/** Lo que guardaba el diseño nuevo antes, solo en este navegador. */
const LEGACY_KEY = "cheque-escenario";
const DELAY_MS = 700;

function readLegacy() {
  try {
    const saved = JSON.parse(localStorage.getItem(LEGACY_KEY) || "{}");
    return Object.fromEntries(PAYCHECK_KEYS.filter((key) => typeof saved[key] === "string" && saved[key] !== "").map((key) => [key, saved[key]]));
  } catch {
    return {};
  }
}

function clearLegacy() {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* Sin almacenamiento no hay nada que limpiar. */
  }
}

/** Huella de los datos que cambian el saldo y la fecha sugeridos. */
export function stateSyncKey(state) {
  return [
    state.today,
    // Editing only a transaction date can leave every all-date balance and
    // row count unchanged while changing the actual cash available today.
    liquidCashToday(state, { requireConfirmed: true }),
    (state.accounts.rows || []).map((a) => `${a.id}:${a.balance}`).join(","),
    (state.debts.rows || []).map((d) => `${d.id}:${d.currentBalance}:${d.nextDue}:${d.minPayment}`).join(","),
    (state.budget?.fijo?.lines || []).map((l) => `${l.id}:${l.monthlyAmount}:${l.nextDue}:${l.dueDay}`).join(","),
    (state.ledger || []).map((m) => `${m.month?.id}:${(m.transactions || []).length}`).join(","),
  ].join("|");
}

/** A confirmed zero is not the same as an unconfirmed empty balance. */
function sameCash(a, b) {
  if (String(a ?? "") === String(b ?? "")) return true;
  if (String(a ?? "").trim() === "" || String(b ?? "").trim() === "") return false;
  return Number.isFinite(Number(a)) && Number(a) === Number(b);
}

/** Both layouts update untouched suggestions, but preserve a local what-if.
 * The bank value remains visible separately and is never replaced in storage. */
export function usePaycheckSuggestions(state, input, setInput) {
  const syncKey = useMemo(() => stateSyncKey(state), [state]);
  const defaults = useMemo(() => paycheckDefaults(state), [state]);
  const prevSync = useRef(syncKey);
  const suggested = useRef({ cash: defaults.cash, payday: defaults.payday });
  useLayoutEffect(() => {
    if (prevSync.current === syncKey) return;
    prevSync.current = syncKey;
    const old = suggested.current;
    const next = { cash: defaults.cash, payday: defaults.payday };
    suggested.current = next;
    setInput(prev => ({
      ...prev,
      cash: sameCash(prev.cash, old.cash) ? next.cash : prev.cash,
      payday: prev.payday === old.payday ? next.payday : prev.payday,
    }));
  }, [syncKey, defaults, setInput]);
  return { suggested, manualCash: !sameCash(input.cash, defaults.cash), accountCash: defaults.cash };
}

/** Campos guardados, como texto para los inputs. Solo los que tienen valor. */
export function savedScenario(state) {
  const stored = state?.settings?.paycheck;
  if (stored && typeof stored === "object") {
    return Object.fromEntries(PAYCHECK_KEYS.filter((key) => stored[key] != null).map((key) => [key, String(stored[key])]));
  }
  return readLegacy();
}

/** Lo que se mandaría a guardar; null si algún campo no es un número válido todavía. */
export function scenarioBody(input) {
  try {
    return Object.fromEntries(PAYCHECK_KEYS.map(key=>[key,paycheckAmount(input?.[key], message=>{throw Error(message);})]));
  } catch { return null; }
}

function storedBody(state) {
  const stored = state?.settings?.paycheck;
  return Object.fromEntries(PAYCHECK_KEYS.map((key) => [key, stored && stored[key] != null ? Number(stored[key]) : null]));
}

/** Only the fields whose displayed default is zero are equivalent to blank.
 * A confirmed zero paycheck/essentials/weekly is different from unknown. */
const sameField = (key, a, b) => {
  const left=a?.[key]??null, right=b?.[key]??null;
  return key==="floor"||key==="hourlyNet" ? (left??0)===(right??0) : left===right;
};
const same = (a, b) => PAYCHECK_KEYS.every(key => sameField(key, a, b));
/** Lo que muestra un campo sin valor guardado (igual que paycheckDefaults). */
const EMPTY = { net: "", hourlyNet: "0", essentials: "", weekly: "", floor: "0" };
const NOMBRES = {
  net: "Cheque neto habitual",
  hourlyNet: "Neto por hora extra",
  essentials: "Gastos por registrar",
  weekly: "Gastos por semana después",
  floor: "Saldo mínimo protegido",
};

/** Los montos que se perderían al borrar, listos para leer. Un cero que ya sale solo no cuenta. */
function montosGuardados(input) {
  return PAYCHECK_KEYS.filter((key) => {
    const text = String(input?.[key] ?? "").trim();
    return text !== "" && !(EMPTY[key] === "0" && Number(text) === 0);
  }).map((key) => `${NOMBRES[key]}: ${money(input[key], { digits: 2 })}`);
}

/**
 * Las dos acciones de Cheque, iguales en las dos vistas. Van separadas porque
 * lo guardado viaja a los otros aparatos: ponerse al día no lo toca, y
 * borrarlo pregunta antes. «Deshacer» no cubre los ajustes.
 */
export function useAccionesEscenario(state, input, setInput, suggested) {
  const montos = montosGuardados(input);
  return {
    hayGuardado: montos.length > 0,
    actualizar() {
      const { cash, payday } = paycheckDefaults(state);
      suggested.current = { cash, payday };
      setInput((prev) => ({ ...prev, cash, payday }));
    },
    borrar() {
      if (!window.confirm(`¿Borrar estos montos de Cheque? También se borran en tus otros aparatos.\n\n${montos.join("\n")}\n\nNo se puede deshacer.`)) return;
      setInput((prev) => ({ ...prev, ...EMPTY }));
    },
  };
}

/**
 * Guarda el escenario poco después de cada cambio y trae los cambios que
 * llegan de la otra vista o de otro aparato.
 * @param {object} state
 * @param {Function|undefined} save   el save() de App; sin él, solo lee
 * @param {object} input              los campos de la pantalla
 * @param {Function} setInput
 */
export function useSharedScenario(state, save, input, setInput) {
  const [failedBodyKey,setFailedBodyKey]=useState(null);
  const stored = storedBody(state);
  const storedKey = JSON.stringify(stored);
  const seen = useRef(storedKey);
  const pending = useRef(false);
  const adopting=useRef(false);
  const generation=useRef(0);
  const flushRef=useRef(null);
  const active=useRef(true);
  useLayoutEffect(()=>{
    active.current=true;
    const routeAtMount=window.location.hash;
    // A hash route changes views without a reload. Flush the last valid edit
    // before the old view is unmounted and its debounce is cancelled.
    const onRoute=()=>flushRef.current?.();
    window.addEventListener("hashchange",onRoute,true);
    return ()=>{if(window.location.hash!==routeAtMount)flushRef.current?.();active.current=false;window.removeEventListener("hashchange",onRoute,true);};
  },[]);


  // Lo que había solo en este navegador pasa a la nube una vez.
  useEffect(() => {
    if (!save || state?.settings?.paycheck) return;
    const legacy = readLegacy();
    if (!Object.keys(legacy).length) return;
    const body = scenarioBody({ ...legacy });
    if (!body) return;
    save(() => api.patchSettings({ paycheck: body })).then(clearLegacy).catch(() => {});
    // Solo al abrir la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cambió en la nube (otra vista u otro aparato): se refleja aquí ANTES de programar escrituras.
  useLayoutEffect(() => {
    if (seen.current === storedKey) return;
    const before = JSON.parse(seen.current);
    seen.current = storedKey;
    const draft = scenarioBody(input);
    if (pending.current || !draft || failedBodyKey === JSON.stringify(draft)) {
      // Rebase only untouched fields, even when one input is currently invalid
      // or a save failed. An invalid field has no parseable value but is still
      // a local edit, not permission to replace it on remote refresh.
      const untouched = PAYCHECK_KEYS.filter(key => {
        try {
          const value = paycheckAmount(input?.[key], message => { throw Error(message); });
          return sameField(key, { [key]: value }, before);
        } catch { return false; }
      });
      if (untouched.some(key => !sameField(key, before, stored))) {
        adopting.current = true;
        setInput(prev => {
          const next = { ...prev };
          for (const key of untouched) next[key] = stored[key] == null ? EMPTY[key] : String(stored[key]);
          return next;
        });
      }
      // If only a dirty field changed remotely, the already-pending local
      // value remains in the form; let the next effect reschedule its save.
      return;
    }
    adopting.current=true;
    setInput((prev) => {
      if (same(scenarioBody(prev), stored)) return prev;
      const next = { ...prev };
      for (const key of PAYCHECK_KEYS) next[key] = stored[key] == null ? EMPTY[key] : String(stored[key]);
      return next;
    });
    // `stored` sale de storedKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedKey, setInput]);

  // Cambió en la pantalla: se guarda al dejar de escribir.
  const body = scenarioBody(input);
  const bodyKey = body ? JSON.stringify(body) : "";
  // A valid draft has its own hashchange flush before navigating. An invalid
  // or already failed write cannot be assumed to persist; guard those too.
  useDraftGuard(Boolean(save&&(!body||!same(body,stored))), { navigation: !body || failedBodyKey===bodyKey });
  useLayoutEffect(() => {
    const id=++generation.current;
    // A remote update schedules setInput above; never enqueue the stale form
    // during the intermediate render, before its new value has appeared.
    const fromRemote=adopting.current;adopting.current=false;
    if (fromRemote || !save || !body || same(body, stored)) {
      pending.current=false;
      flushRef.current=null;
      return undefined;
    }
    pending.current=true;
    const owner=getStatus()?.email||"";
    let sent=false;
    let timer;
    const flush=()=>{
      if(sent||!active.current||id!==generation.current)return;
      sent=true;
      clearTimeout(timer);
      if(flushRef.current===flush)flushRef.current=null;
      // An unauthenticated/other household must never receive a queued edit.
      if((getStatus()?.email||"")!==owner){pending.current=false;return;}
      save(()=>{
        if((getStatus()?.email||"")!==owner)throw new Error("La sesión cambió; el escenario no se guardó en otra cuenta.");
        return api.patchSettings({paycheck:body});
      })
        .then(clearLegacy)
        .catch(()=>{if(active.current&&generation.current===id)setFailedBodyKey(bodyKey);/* App muestra el error de guardado. */})
        .finally(()=>{if(generation.current===id)pending.current=false;});
    };
    flushRef.current=flush;
    timer=setTimeout(flush,DELAY_MS);
    return ()=>{clearTimeout(timer);if(flushRef.current===flush)flushRef.current=null;};
    // body y stored salen de sus claves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyKey, storedKey, save]);
}
