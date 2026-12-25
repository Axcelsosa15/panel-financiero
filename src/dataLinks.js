/**
 * Contextual deep links between related pages (Spanish).
 * Pure helpers — no finance mutations.
 */

/** @typedef {{ id: string, href: string, label: string, hint?: string }} DataLink */

/**
 * Active week number from Mes/Semana/Día or Presupuesto routes, else null.
 */
export function routeWeek(route) {
  const mesWeek = /^\/mes\/\d+\/semana\/([1-4])/.exec(route || "");
  if (mesWeek) return Number(mesWeek[1]);
  const budgetWeek = /^\/presupuesto\/([1-4])/.exec(route || "");
  if (budgetWeek) return Number(budgetWeek[1]);
  return null;
}

/**
 * Active month id from Mes drill routes, else activeMonth.id.
 */
export function routeMonthId(route, state) {
  const match = /^\/mes\/(\d+)/.exec(route || "");
  if (match) return Number(match[1]);
  return state?.activeMonth?.id ?? null;
}

/**
 * Build jump chips for the current route.
 * @returns {DataLink[]}
 */
export function buildDataLinks(route, state) {
  const links = [];
  const push = (id, href, label, hint) => {
    if (links.some((item) => item.id === id || item.href === href)) return;
    links.push({ id, href, label, hint });
  };

  const monthId = routeMonthId(route, state);
  const week = routeWeek(route);
  const monthLabel = state?.activeMonth?.label || "Mes";
  const path = route || "/";

  const onMes =
    path === "/mes" ||
    path.startsWith("/mes/");
  const onPresupuesto = path.startsWith("/presupuesto");
  const onSemana = /^\/mes\/\d+\/semana\//.test(path);
  const onDia = /^\/mes\/\d+\/dia\//.test(path);
  const onCuentas = path.startsWith("/cuentas");
  const onEquity = path.startsWith("/equity") || path.startsWith("/inversiones");
  const onBalance = path.startsWith("/balance");
  const onProp = path.startsWith("/prop-firms");
  const onDeudas = path.startsWith("/deudas");
  const onProximos = path.startsWith("/proximos");
  const onSimulador = path.startsWith("/simulador");
  const onResumen = path === "/panorama";
  const onDetalle = path.startsWith("/detalle");
  const onAnual = path.startsWith("/anual");
  const onCheque = path === "/cheque" || path.startsWith("/cheque/");

  if (path === "/mapa-bancario") {
    push("cuentas", "#/cuentas", "Cuentas", "Saldos y transferencias");
    push("detalle", "#/detalle", "Movimientos", "Conciliación");
    push("balance", "#/balance", "Balance", "Patrimonio");
  }
  if (path === "/mapa-financiero") {
    push("cuentas", "#/cuentas", "Cuentas", "Gestionar conexiones");
    push("proximos", "#/proximos", "Próximos", "Vencimientos");
    push("cheque", "#/cheque", "Cheque", "Liquidez semanal");
    push("equity", "#/equity", "Capital");
  }
  if (onCuentas || onProximos || onCheque || onResumen) push("mapa-financiero", "#/mapa-financiero", "Mapa financiero", "Calendario y conexiones");
  // Panorama ↔ Patrones (mapa de pestañas): el hábito de Panorama se explica
  // con tu diario en Hoy › Patrones. Abre el marco, como el enlace «Hoy» del menú.
  if (onResumen) push("patrones", "#/hoy/patrones", "Patrones", "Lo que se repite en tu diario");

  if (path === "/etapas") {
    push("cheque", "#/cheque", "Cheque", "Revisión semanal");
    push("deudas", "#/deudas", "Pasivos");
    push("presupuesto", "#/presupuesto", "Presupuesto");
    push("balance", "#/balance", "Balance");
    push("equity", "#/equity", "Capital");
  }
  if (onResumen || onBalance || onDeudas || onCheque) {
    push("etapas", "#/etapas", "Etapas", "Plan financiero");
  }

  if (onMes || onSemana || onDia) {
    if (week != null) {
      push("presupuesto-week", `#/presupuesto/${week}`, `Plan semana ${week}`, "Presupuesto");
    } else {
      push("presupuesto", "#/presupuesto", "Presupuesto", monthLabel);
    }
    push("proximos", "#/proximos", "Próximos");
    push("cheque", "#/cheque", "Cheque", "Para gastar hasta cobrar");
    push("balance", "#/balance", "Balance");
    if (onSemana || onDia) {
      push("mes", `#/mes/${monthId || ""}`.replace(/\/$/, ""), "Mes completo", monthLabel);
    }
  }

  if (onPresupuesto) {
    if (monthId && week != null) {
      push("mes-week", `#/mes/${monthId}/semana/${week}`, `Real semana ${week}`, "Mes");
    } else if (monthId) {
      push("mes", `#/mes/${monthId}`, "Mes real", monthLabel);
    } else {
      push("mes", "#/mes", "Mes");
    }
    push("cheque", "#/cheque", "Cheque", "Plan semanal de liquidez");
    push("proximos", "#/proximos", "Próximos");
    push("deudas", "#/deudas", "Pasivos");
  }

  if (onCheque) {
    push("cuentas", "#/cuentas", "Cuentas", "Saldo líquido");
    push("presupuesto", "#/presupuesto", "Presupuesto", "Ingresos y fijos");
    push("proximos", "#/proximos", "Próximos");
    push("deudas", "#/deudas", "Pasivos", "Mínimos y fechas");
    push("simulador", "#/simulador", "Simulador", "Estrategia de pago");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mes", monthLabel);
  }

  if (onCuentas) {
    push("mapa-bancario", "#/mapa-bancario", "Mapa bancario", "Instituciones, cuentas y tarjetas");
    push("equity", "#/equity", "Capital", "Inversiones + ahorros");
    push("equity-ahorros", "#/equity#ahorros", "Ahorros (yield)", "Capital");
    push("balance", "#/balance", "Balance");
    push("transfer", "#/cuentas#transferencia", "Ir a transferencia");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mes", monthLabel);
  }

  if (onEquity) {
    push("cuentas", "#/cuentas", "Cuentas", "Líquido");
    push("cuentas-transfer", "#/cuentas#transferencia", "Transferir líquido");
    push("balance", "#/balance", "Balance");
    push("prop", "#/prop-firms", "Fondeo");
    if (monthId) push("mes-ahorro", `#/mes/${monthId}`, "Ahorro en Mes", monthLabel);
  }

  if (onBalance) {
    push("cuentas", "#/cuentas", "Cuentas");
    push("equity", "#/equity", "Capital");
    push("deudas", "#/deudas", "Pasivos");
    push("prop", "#/prop-firms", "Fondeo");
    push("resumen", "#/panorama", "Panorama");
  }

  if (onProp) {
    push("equity", "#/equity", "Capital", "Patrimonio productivo");
    push("balance", "#/balance", "Balance");
    push("cuentas", "#/cuentas", "Cuentas");
    if (monthId) push("mes", `#/mes/${monthId}`, "Anotar en Mes", monthLabel);
  }

  if (onDeudas) {
    push("simulador", "#/simulador", "Simulador");
    push("cheque", "#/cheque", "Cheque", "Pago extra y liquidez");
    push("proximos", "#/proximos", "Próximos");
    push("presupuesto", "#/presupuesto", "Presupuesto");
    push("balance", "#/balance", "Balance");
    if (monthId) push("mes", `#/mes/${monthId}`, "Pagos en Mes", monthLabel);
  }

  if (onProximos) {
    push("deudas", "#/deudas", "Pasivos", "Día límite");
    push("presupuesto", "#/presupuesto", "Presupuesto", "Día de pago");
    push("cheque", "#/cheque", "Cheque", "Hasta el cobro");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mes", monthLabel);
  }

  if (onSimulador) {
    push("deudas", "#/deudas", "Pasivos");
    push("cheque", "#/cheque", "Cheque", "Pago único y margen");
    push("balance", "#/balance", "Balance");
    push("detalle", "#/detalle", "Movimientos");
  }

  if (onResumen || onDetalle) {
    push("mes", monthId ? `#/mes/${monthId}` : "#/mes", "Mes", monthLabel);
    push("presupuesto", "#/presupuesto", "Presupuesto");
    push("cheque", "#/cheque", "Cheque", "Para gastar hasta cobrar");
    push("balance", "#/balance", "Balance");
    push("equity", "#/equity", "Capital", "Patrimonio productivo");
    push("equity-ahorros", "#/equity#ahorros", "Ahorros (yield)", "Capital");
    push("deudas", "#/deudas", "Pasivos");
    push("proximos", "#/proximos", "Próximos");
  }

  if (onAnual) {
    push("mes", monthId ? `#/mes/${monthId}` : "#/mes", "Mes activo", monthLabel);
    push("resumen", "#/panorama", "Panorama");
    push("balance", "#/balance", "Balance");
  }

  if (path.startsWith("/ajustes")) {
    push("ayuda", "#/ayuda", "Guía");
    push("categorias", "#/categorias", "Categorías");
    push("resumen", "#/panorama", "Panorama");
  }

  return links;
}

/**
 * Full Conexiones catalog for Ajustes — one group per page context.
 * @returns {{ id: string, title: string, route: string, links: DataLink[] }[]}
 */
export function buildAllDataLinkGroups(state) {
  const monthId = state?.activeMonth?.id;
  const contexts = [
    { id: "resumen", title: "Panorama / Movimientos", route: "/panorama" },
    { id: "mes", title: "Mes", route: monthId ? `/mes/${monthId}` : "/mes" },
    { id: "semana", title: "Semana", route: monthId ? `/mes/${monthId}/semana/1` : "/mes" },
    { id: "presupuesto", title: "Presupuesto", route: "/presupuesto/1" },
    { id: "cheque", title: "Cheque", route: "/cheque" },
    { id: "cuentas", title: "Cuentas", route: "/cuentas" },
    { id: "mapa-financiero", title: "Mapa financiero", route: "/mapa-financiero" },
    { id: "mapa-bancario", title: "Mapa bancario", route: "/mapa-bancario" },
    { id: "equity", title: "Capital", route: "/equity" },
    { id: "balance", title: "Balance", route: "/balance" },
    { id: "prop", title: "Fondeo", route: "/prop-firms" },
    { id: "deudas", title: "Pasivos", route: "/deudas" },
    { id: "proximos", title: "Próximos", route: "/proximos" },
    { id: "simulador", title: "Simulador", route: "/simulador" },
    { id: "anual", title: "Anual", route: "/anual" },
    { id: "etapas", title: "Etapas", route: "/etapas" },
  ];

  return contexts
    .map((ctx) => ({
      ...ctx,
      links: buildDataLinks(ctx.route, state),
    }))
    .filter((ctx) => ctx.links.length > 0);
}
