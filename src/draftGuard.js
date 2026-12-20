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
const listeners = new Set();

function notify() {
  for (const fn of listeners) fn(dirty.size > 0);
}

/** Marca (o desmarca) un formulario con algo sin guardar. */
export function setDraft(id, isDirty) {
  const before = dirty.size > 0;
  if (isDirty) dirty.add(id);
  else dirty.delete(id);
  if (before !== dirty.size > 0) notify();
}

/** ¿Hay algún formulario con algo sin guardar? */
export function hasDrafts() {
  return dirty.size > 0;
}

/** Avisa cada vez que cambia si hay borradores. Devuelve cómo dejar de escuchar. */
export function onDraftsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Para las pruebas. */
export function clearDrafts() {
  dirty.clear();
  notify();
}

/** Un formulario dice si tiene algo sin guardar; al desmontarse se borra solo. */
export function useDraftGuard(isDirty) {
  const id = useRef(null);
  if (id.current == null) id.current = Symbol("borrador");
  // useLayoutEffect: el aviso de borrador llega en el mismo render que lo
  // crea, sin esperar al efecto normal (una carrera dejaba cerrar la hoja
  // de Gasto rápido con el monto escrito).
  useLayoutEffect(() => {
    setDraft(id.current, Boolean(isDirty));
  }, [isDirty]);
  useLayoutEffect(() => {
    const key = id.current;
    return () => setDraft(key, false);
  }, []);
}
