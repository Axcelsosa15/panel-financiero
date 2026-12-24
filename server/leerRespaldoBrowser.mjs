/**
 * El hogar que guarda el respaldo, como texto. En localStorage queda su ficha y
 * el hogar está en IndexedDB (src/copiasDb.js); si IndexedDB falló, está entero ahí.
 */
export function textoRespaldo(page) {
  return page.evaluate(async () => {
    const ficha = JSON.parse(localStorage.getItem("panel-financiero-model-v1.respaldo") || "null");
    if (!ficha) return "";
    if (!ficha.db) return JSON.stringify(ficha.model);
    const db = await new Promise((resolve, reject) => {
      const pedido = indexedDB.open("panel-financiero-copias");
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
    const texto = await new Promise((resolve, reject) => {
      const pedido = db.transaction("textos").objectStore("textos").get(ficha.db);
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
    db.close();
    return texto || "";
  });
}
