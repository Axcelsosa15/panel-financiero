import { leerMonto } from "../../server/fieldParsers.js";

export const MONTO_MAYOR_QUE_CERO = "Pon un monto mayor que cero";

/**
 * Lo que la base rechaza al editar un monto (L2-14): $0 nunca, y vacío si el
 * movimiento ya tenía monto. Una fila en blanco de Mes sí puede seguir sin
 * monto. Devuelve el aviso o "" (los montos mal escritos los avisa Edit).
 */
export function problemaMonto(next, anterior) {
  const texto = String(next ?? "").trim();
  if (!texto) return anterior != null && anterior !== "" ? MONTO_MAYOR_QUE_CERO : "";
  const { value, error } = leerMonto(texto);
  if (error) return "";
  return value === 0 ? MONTO_MAYOR_QUE_CERO : "";
}
