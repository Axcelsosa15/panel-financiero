/**
 * Fondeo desde el + (lista 1, punto 26): qué evaluaciones pueden recibir un
 * payout. Las activas y aprobadas, primero las aprobadas (son las que suelen
 * pagar), luego la compra más nueva. Función pura.
 */
export function opcionesPayout(rows) {
  const orden = { aprobada: 0, activa: 1 };
  return (rows || [])
    .filter((row) => row && (row.status === "aprobada" || row.status === "activa"))
    .sort((a, b) => orden[a.status] - orden[b.status] || String(b.purchaseDate || "").localeCompare(String(a.purchaseDate || "")) || (b.id ?? 0) - (a.id ?? 0))
    .map((row) => {
      const titulo = [row.firmName, row.label].filter(Boolean).join(" · ") || "Sin nombre";
      return { id: row.id, status: row.status, titulo, nombre: titulo + (row.status === "aprobada" ? " (aprobada)" : "") };
    });
}
