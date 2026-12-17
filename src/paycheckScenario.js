/**
 * Escenario de Cheque compartido entre el diseño nuevo y el panel clásico.
 *
 * Lo que se repite cada cobro (cheque neto, neto por hora extra, gastos hasta
 * cobrar, gastos por semana y saldo mínimo) se guarda en los ajustes del hogar,
 * así que viaja con la nube: lo que escribes en una vista aparece en la otra y
 * en el móvil. El saldo de hoy, la fecha y las horas extra salen de tus datos
 * o cambian cada cobro, y se quedan en la pantalla.
 */
import { useEffect, useRef } from "react";
import { api } from "./api";
import { PAYCHECK_KEYS } from "../server/paycheckSettings.js";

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
  const out = {};
  for (const key of PAYCHECK_KEYS) {
    const raw = String(input?.[key] ?? "").trim();
    if (raw === "") {
      out[key] = null;
      continue;
    }
    const number = Number(raw);
    if (!Number.isFinite(number) || number < 0) return null;
    out[key] = number;
  }
  return out;
}

function storedBody(state) {
  const stored = state?.settings?.paycheck;
  return Object.fromEntries(PAYCHECK_KEYS.map((key) => [key, stored && stored[key] != null ? Number(stored[key]) : null]));
}

/** Vacío y 0 cuentan igual: así abrir la página con los valores por defecto no guarda nada. */
const same = (a, b) => PAYCHECK_KEYS.every((key) => (a?.[key] || 0) === (b?.[key] || 0));
/** Lo que muestra un campo sin valor guardado (igual que paycheckDefaults). */
const EMPTY = { net: "", hourlyNet: "0", essentials: "", weekly: "", floor: "0" };

/**
 * Guarda el escenario poco después de cada cambio y trae los cambios que
 * llegan de la otra vista o de otro aparato.
 * @param {object} state
 * @param {Function|undefined} save   el save() de App; sin él, solo lee
 * @param {object} input              los campos de la pantalla
 * @param {Function} setInput
 */
export function useSharedScenario(state, save, input, setInput) {
  const stored = storedBody(state);
  const storedKey = JSON.stringify(stored);
  const seen = useRef(storedKey);
  const pending = useRef(false);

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

  // Cambió en la nube (otra vista u otro aparato): se refleja aquí.
  useEffect(() => {
    if (seen.current === storedKey) return;
    seen.current = storedKey;
    if (pending.current) return;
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
  useEffect(() => {
    if (!save || !body || same(body, stored)) {
      pending.current = false;
      return undefined;
    }
    pending.current = true;
    const timer = setTimeout(() => {
      save(() => api.patchSettings({ paycheck: body }))
        .then(clearLegacy)
        .catch(() => {})
        .finally(() => {
          pending.current = false;
        });
    }, DELAY_MS);
    return () => clearTimeout(timer);
    // body y stored salen de sus claves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyKey, storedKey, save]);
}
