/** Evaluate the original browser predicate directly and poll from Node.
 * Playwright waitForFunction compiles it in the page, which violates Pages'
 * script-src when unsafe-eval is disabled. Bound the whole operation, including
 * async predicates (e.g. serviceWorker.ready), to the caller's original timeout.
 */
export async function waitForPageState(page, predicate, arg, timeout = 30000) {
  const deadline = Date.now() + timeout;
  let timer, elapsed = false;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => {
      elapsed = true;
      reject(new Error(`Timed out after ${timeout}ms waiting for browser predicate: ${predicate}`));
    }, timeout);
  });
  const poll = async () => {
    for (;;) {
      if (elapsed) return;
      if (await page.evaluate(predicate, arg)) return;
      if (elapsed) return;
      await new Promise(resolve => setTimeout(resolve, Math.min(100, Math.max(0, deadline - Date.now()))));
    }
  };
  try {
    await Promise.race([poll(), expired]);
  } finally {
    clearTimeout(timer);
    elapsed = true;
  }
}

/** Espera a que la app haya abierto el hogar guardado en `key`.
 * Al abrir en un mes nuevo, `cerrarAlAbrir` (src/clientStore.js) escribe una vez
 * la marca `patrimonioMensual`, y eso puede pasar después de que termine goto().
 * Una prueba de «mirar no guarda» que toma su foto antes de esa escritura la
 * confunde con un cambio. No sirve para un hogar vacío: ahí no se escribe nada.
 */
export const waitForHouseholdOpen = (page, key, timeout = 10000) =>
  waitForPageState(page, k => JSON.parse(localStorage.getItem(k) ?? "null")?.settings?.patrimonioMensual != null, key, timeout);
