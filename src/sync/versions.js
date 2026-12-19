/**
 * Lista de versiones guardadas en la nube, en palabras: cuándo, desde qué
 * aparato y qué cambió. Sin Supabase, para poder probarla en Node.
 */

const KEY_LABELS = {
  txns: "movimientos",
  debts: "deudas",
  accounts: "cuentas",
  categories: "categorías",
  budgetLines: "presupuesto",
  months: "meses",
  plans: "gastos planeados",
  journal: "cierres del día",
  manualPayments: "pagos sueltos",
  savings: "ahorros",
  investments: "inversiones",
  investmentAccounts: "cuentas de inversión",
  investmentGoals: "metas",
  propEvals: "evaluaciones",
  settings: "ajustes",
  household: "hogar",
};

/** Qué cambió en una versión, en palabras («movimientos, cuentas»). */
export function changedLabel(keys) {
  const labels = [...new Set((keys || []).map((key) => KEY_LABELS[key]).filter(Boolean))];
  return labels.length ? labels.join(", ") : "";
}

/**
 * @param {{revision:number, saved_at:string}[]} snapshots  copias completas (más nueva primero)
 * @param {{revision:number, device?:string, changed_keys?:string[]}[]} changes  bitácora
 * @param {number|null} currentRev  versión que la nube tiene ahora
 */
export function describeVersions(snapshots, changes, currentRev) {
  const byRevision = new Map((changes || []).map((row) => [Number(row.revision), row]));
  return [...(snapshots || [])]
    .sort((a, b) => Number(b.revision) - Number(a.revision))
    .map((snap) => {
      const change = byRevision.get(Number(snap.revision));
      return {
        revision: Number(snap.revision),
        savedAt: snap.saved_at,
        device: change?.device || "",
        changed: changedLabel(change?.changed_keys),
        isCurrent: currentRev != null && Number(snap.revision) === Number(currentRev),
      };
    });
}

/**
 * Por qué no se puede volver atrás ahora, o null si se puede.
 * Volver con cambios sin subir los perdería; con la nube cambiando, podría pisar algo nuevo.
 */
export function restoreBlocker({ signedIn, dirty, syncState }) {
  if (!signedIn) return "Entra con tu cuenta para ver y usar las versiones guardadas.";
  if (dirty) return "Hay cambios en este aparato que todavía no subieron. Toca «Sincronizar ahora» y vuelve a intentar.";
  if (syncState === "syncing") return "Estoy sincronizando. Espera un momento y vuelve a intentar.";
  if (syncState === "offline") return "Sin internet no se puede volver a una versión guardada.";
  return null;
}
