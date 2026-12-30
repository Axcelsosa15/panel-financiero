/**
 * El aviso global de «no se pudo guardar» (AUD-017 / PF-AUDIT-017).
 *
 * Cada acción borra el aviso al empezar. Si falla, el aviso se pinta un tick
 * después, para que un editor montado muestre antes su propio error en línea
 * (esos no se repiten arriba). Antes solo pintaba si era la última acción: si
 * otra ya esperaba en la cola, el fallo se perdía sin aviso aunque el cambio
 * no se hubiera guardado. Ahora el fallo se muestra igual, y se va cuando la
 * persona hace otra acción después de verlo.
 */
/**
 * @param {(message: string) => void} setError
 * @param {(error?: unknown) => boolean} [isInlineError]
 * @param {(fn: () => void) => void} [defer]
 */
export function createSaveNotice(setError, isInlineError = () => false, defer = (fn) => { setTimeout(fn, 0); }) {
  return {
    start() { setError(""); },
    /** @param {unknown} error */
    fail(error) {
      defer(() => { if (!isInlineError(error)) setError(/** @type {any} */ (error)?.message || "No se pudo guardar"); });
    },
  };
}
