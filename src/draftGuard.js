/**
 * Formularios a medio llenar (Gasto rápido, Varios gastos, Cierre…).
 *
 * A las 12:00 AM el panel pasa al día nuevo y las páginas vuelven a nacer para
 * que sus formularios tomen la fecha nueva. Eso borraba lo que estabas
 * escribiendo justo a esa hora. Ahora cada formulario avisa aquí si tiene algo
 * sin guardar, y el cambio de día espera a que lo guardes o lo dejes.
 * Sin React: el contador es un módulo y `useDraftGuard` es la cara para React.
 */
import { useLayoutEffect, useRef } from "react";

const dirty = new Set();
const navigationDirty = new Set();
const listeners = new Set();
/** Gasto rápido cerrado con algo escrito: ya no hay formulario en pantalla, pero el dato existe. */
let retained = false;

function notify() {
  for (const fn of listeners) fn(dirty.size > 0, hasUnsaved());
}

/** Marca (o desmarca) un formulario con algo sin guardar. */
export function setDraft(id, isDirty, blocksNavigation = true) {
  const before = dirty.size > 0;
  if (isDirty) dirty.add(id);
  else dirty.delete(id);
  if (isDirty && blocksNavigation) navigationDirty.add(id);
  else navigationDirty.delete(id);
  if (before !== dirty.size > 0) notify();
}

/** ¿Hay algún formulario con algo sin guardar? */
export function hasDrafts() {
  return dirty.size > 0;
}

/**
 * Un borrador que se guarda en memoria con su formulario ya cerrado. Solo una
 * recarga lo borraría, así que solo frena recargas: no pregunta al navegar ni
 * detiene el cambio de día (los demás formularios tienen que tomar la fecha nueva).
 */
export function setRetainedDraft(isRetained) {
  if (retained === Boolean(isRetained)) return;
  retained = Boolean(isRetained);
  notify();
}

/** ¿Una recarga borraría algo? Formularios abiertos o el borrador retenido. */
export function hasUnsaved() {
  return dirty.size > 0 || retained;
}

/** Valid autosaving forms may flush on navigation; reload still protects them. */
export function hasNavigationDrafts() { return navigationDirty.size > 0; }

/** Avisa con (hay formularios sin guardar, una recarga perdería algo). Devuelve cómo dejar de escuchar. */
export function onDraftsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Warn only while there is a real draft, not for ordinary clean reloads.
 * Manual AutoUpdate already asks before discarding; its approved reload
 * consumes the exemption rather than displaying a second native prompt.
 */
let unloadApproved = false;
export function approveDraftUnload() { unloadApproved = true; }
export function installDraftUnloadGuard(target = window) {
  let listening = false;
  function beforeUnload(event) {
    if (unloadApproved) { unloadApproved = false; return; }
    if (!hasUnsaved()) return;
    event.preventDefault();
    event.returnValue = "";
  }
  function update(_open, isDirty) {
    if (isDirty && !listening) {
      listening = true;
      target.addEventListener("beforeunload", beforeUnload);
    } else if (!isDirty && listening) {
      listening = false;
      unloadApproved = false;
      target.removeEventListener("beforeunload", beforeUnload);
    }
  }
  const stop = onDraftsChange(update);
  update(hasDrafts(), hasUnsaved());
  return () => {
    stop();
    if (listening) target.removeEventListener("beforeunload", beforeUnload);
    unloadApproved = false;
  };
}

/** Para las pruebas. */
export function clearDrafts() {
  dirty.clear();
  navigationDirty.clear();
  retained = false;
  notify();
}

/** Un formulario dice si tiene algo sin guardar; al desmontarse se borra solo. */
export function useDraftGuard(isDirty, { navigation = true } = {}) {
  const id = useRef(null);
  if (id.current == null) id.current = Symbol("borrador");
  // useLayoutEffect: el aviso de borrador llega en el mismo render que lo
  // crea, sin esperar al efecto normal (una carrera dejaba cerrar la hoja
  // de Gasto rápido con el monto escrito).
  useLayoutEffect(() => {
    setDraft(id.current, Boolean(isDirty), navigation);
  }, [isDirty, navigation]);
  useLayoutEffect(() => {
    const key = id.current;
    return () => setDraft(key, false);
  }, []);
}
