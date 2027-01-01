import { cuenta, fecha, fechaCorta, money } from "../format.js";

/** Cómo se llama cada dato que puede chocar, y cómo se escribe su valor. */
const MONTOS = new Set(["amount", "monthlyAmount", "currentBalance", "originalBalance", "minPayment", "openingBalance",
  "settlementOffer", "overdueOverride", "saved", "extraPayment", "emergencyFund", "balance",
  "targetAmount", "currentValue", "costBasis", "cost", "payoutAmount"]);
const CAMPOS = {
  amount: "monto", monthlyAmount: "monto del mes", currentBalance: "saldo", originalBalance: "saldo original",
  minPayment: "pago mínimo", openingBalance: "saldo inicial", settlementOffer: "oferta", overdueOverride: "atraso",
  saved: "apartado", extraPayment: "pago extra", emergencyFund: "fondo de emergencia", balance: "saldo",
  targetAmount: "monto de la meta", currentValue: "valor", costBasis: "costo", cost: "costo", payoutAmount: "retiro",
  targetDate: "fecha", payoutDate: "fecha del retiro", purchaseDate: "fecha", collectionDate: "fecha", settlementDeadline: "fecha límite", apr: "interés", date: "fecha", dueDate: "fecha", dueDay: "día de pago", time: "hora", dueTime: "hora",
  week: "semana", name: "nombre", debtName: "deuda", notes: "nota", note: "nota", mood: "cómo te fue", paid: "pagado",
  method: "método", section: "tipo", status: "estado", accountId: "cuenta", monthId: "mes", plan: "cuotas", topes: "topes por categoría", reglas: "reglas", ledgerViews: "vistas de movimientos", filter:"filtro completo",
  retos: "reto", paycheck: "cheque", strategy: "estrategia", monthChoice: "mes activo", windowDays: "días de Próximos",
  collector: "agencia", decision: "decisión",
};

export function valorChoque({ lista, ruta }, valor, state) {
  const campo = ruta.at(-1);
  if(lista==="settings.reglas"){
    return valor==null?"Eliminar regla":`«${valor.texto}» → ${valor.categoria} (${valor.seccion})`;
  }
  if(lista==="settings.topes"){
    if(valor==null)return "Eliminar tope";
    return [valor.dia!=null?`Día ${money(valor.dia)}`:null,valor.semana!=null?`Semana ${money(valor.semana)}`:null,valor.cuentaId!=null?`Cuenta: ${state?.accounts?.rows?.find(row=>row.id===valor.cuentaId)?.name||"otra cuenta"}`:null].filter(Boolean).join(" · ")||"Sin tope";
  }
  if (valor == null || valor === "") return campo === "paid" ? "no" : "vacío";
  if (campo === "paid") return valor ? "sí" : "no";
  if (Array.isArray(valor)) {
    if (campo === "topes") return cuenta(valor.length, "tope", "topes");
    if (campo === "reglas") return cuenta(valor.length, "regla", "reglas");
    if (campo === "ledgerViews") return cuenta(valor.length, "vista", "vistas");
    return ruta[0] === "plan" ? cuenta(valor.length, "cuota", "cuotas") : cuenta(valor.length, "elemento", "elementos");
  }
  if (typeof valor === "object") {
    if(lista==="settings.ledgerViews"&&campo==="filter"){
      const parts=[];
      if(valor.query)parts.push(`Buscar «${valor.query}»`);
      if(valor.sectionId&&valor.sectionId!=="all")parts.push(`Sección: ${valor.sectionId}`);
      const months=[...(state?.months?.plan||[]),...(state?.months?.history||[])];
      const month=id=>months.find(row=>row.id===id)?.label||`mes #${id}`;
      if(valor.fromMonthId!=null)parts.push(`Desde ${month(valor.fromMonthId)}`);
      if(valor.toMonthId!=null)parts.push(`Hasta ${month(valor.toMonthId)}`);
      if(valor.accountId==="none")parts.push("Sin cuenta");
      else if(valor.accountId!=null&&valor.accountId!=="all")parts.push(`Cuenta: ${state?.accounts?.rows?.find(row=>row.id===valor.accountId)?.name||`#${valor.accountId}`}`);
      if(valor.methodLiteral||valor.method&&valor.method!=="all")parts.push(valor.method==="none"&&!valor.methodLiteral?"Sin método":`Método: ${valor.method}`);
      if(valor.minAmount!=null)parts.push(`Mín. ${money(valor.minAmount)}`);
      if(valor.maxAmount!=null)parts.push(`Máx. ${money(valor.maxAmount)}`);
      if(valor.paid&&valor.paid!=="all")parts.push(valor.paid==="paid"?"Pagados":"Pendientes");
      if(valor.avisos&&valor.avisos!=="all")parts.push(valor.avisos==="with"?"Con avisos":"Sin avisos");
      return parts.join(" · ")||"Todos los movimientos";
    }
    return lista === "journal" ? [valor.mood, valor.note && `«${valor.note}»`].filter(Boolean).join(" · ") : "otra versión";
  }
  if (typeof valor === "number" && MONTOS.has(campo)) return money(valor);
  if (campo === "apr") return `${Math.round(valor * 10000) / 100}%`;
  if (campo === "accountId") return state?.accounts?.rows?.find((row) => row.id === valor)?.name || "otra cuenta";
  if (campo === "monthId") return [...(state?.months?.plan || []), ...(state?.months?.history || [])].find((row) => row.id === valor)?.label || "otro mes";
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return fecha(valor);
  return typeof valor === "string" ? `«${valor.length > 60 ? `${valor.slice(0, 57)}…` : valor}»` : String(valor);
}

export function tituloChoque({ lista, nombre, ruta }) {
  if(lista==="settings.reglas")return `Regla «${nombre}»`;
  if(lista==="settings.topes")return `Tope de ${nombre}`;
  if (lista === "journal") return `Cierre del ${fechaCorta(nombre) || "día"}`;
  const campo = CAMPOS[ruta.at(-1)] || CAMPOS[ruta.find((paso) => CAMPOS[paso])] || "dato";
  if (!lista && ruta[0] === "household") return "Nombre del hogar";
  const quien = lista ? (/^\d{4}-\d{2}-\d{2}$/.test(nombre) ? `Movimiento del ${fechaCorta(nombre)}` : nombre) : "Ajustes";
  return quien ? `${quien}: ${campo}` : campo[0].toUpperCase() + campo.slice(1);
}
