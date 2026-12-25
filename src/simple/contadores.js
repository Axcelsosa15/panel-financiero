/**
 * Contadores de las pestañas: cuánto espera en una pestaña sin abrirla.
 *
 * - Pendientes: movimientos sin categoría.
 * - Pagos fijos: pagos que vencen hoy o ya vencieron sin pagar.
 *
 * Solo lee el estado; un 0 no se muestra. Para agregar uno, suma su id aquí.
 */
import { pendingTxns } from "./simpleModel.js";
import { pagosFijos } from "./pagosFijos.js";

const CONTADORES = {
  pendientes: {
    cuantos: (state) => pendingTxns(state).length,
    texto: (n) => (n === 1 ? "1 movimiento sin categoría" : `${n} movimientos sin categoría`),
  },
  "pagos-fijos": {
    cuantos: (state) => {
      const pagos = pagosFijos(state);
      return pagos.vencidos + pagos.hoyCount;
    },
    texto: (n) => (n === 1 ? "1 pago vence hoy o ya venció" : `${n} pagos vencen hoy o ya vencieron`),
  },
};

/** { [idDePestaña]: { n, texto } } solo para las que tienen algo esperando. */
export function contadoresPestanas(state) {
  const salida = {};
  if (!state) return salida;
  for (const [id, contador] of Object.entries(CONTADORES)) {
    let n;
    try {
      n = contador.cuantos(state);
    } catch (error) {
      // Un contador roto no tumba la barra de pestañas: se queda sin número.
      console.warn(`contador de ${id}:`, error);
      n = 0;
    }
    if (n > 0) salida[id] = { n, texto: contador.texto(n) };
  }
  return salida;
}
