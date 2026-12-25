/** Selected bank links must be one-to-one before a projected balance is meaningful. */
export function reviewProgress(elegidas) {
  const enlaces = new Map();
  const pendientes = new Set();
  for (const { fila, accion } of elegidas) {
    if (fila.grupo === "fuera") continue;
    if (!accion) pendientes.add(fila.ref);
    if (accion?.startsWith("enlazar:")) {
      const refs = enlaces.get(accion) || [];
      refs.push(fila.ref);
      enlaces.set(accion, refs);
    }
  }
  const conflictos = new Set([...enlaces.values()].filter(refs => refs.length > 1).flat());
  return { pendientes, conflictos, porResolver: new Set([...pendientes, ...conflictos]) };
}
