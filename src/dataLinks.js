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
  const monthLabel = state?.activeMonth?.label || "Mensual";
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
  const onResumen = path === "/" || path === "";
  const onDetalle = path.startsWith("/detalle");
  const onAnual = path.startsWith("/anual");
  const onCheque = path === "/cheque" || path.startsWith("/cheque/");

  if (onMes || onSemana || onDia) {
    if (week != null) {
      push("presupuesto-week", `#/presupuesto/${week}`, `Plan semana ${week}`, "Presupuesto");
    } else {
      push("presupuesto", "#/presupuesto", "Presupuesto", monthLabel);
    }
    push("proximos", "#/proximos", "Por venir");
    push("cheque", "#/cheque", "Mi nómina", "Disponible hasta cobrar");
    push("balance", "#/balance", "Balance general");
    if (onSemana || onDia) {
      push("mes", `#/mes/${monthId || ""}`.replace(/\/$/, ""), "Mensual completo", monthLabel);
    }
  }

  if (onPresupuesto) {
    if (monthId && week != null) {
      push("mes-week", `#/mes/${monthId}/semana/${week}`, `Real semana ${week}`, "Mensual");
    } else if (monthId) {
      push("mes", `#/mes/${monthId}`, "Mensual real", monthLabel);
    } else {
      push("mes", "#/mes", "Mensual");
    }
    push("cheque", "#/cheque", "Mi nómina", "Plan semanal de liquidez");
    push("proximos", "#/proximos", "Por venir");
    push("deudas", "#/deudas", "Pasivos");
  }

  if (onCheque) {
    push("cuentas", "#/cuentas", "Cuentas", "Saldo líquido");
    push("presupuesto", "#/presupuesto", "Presupuesto", "Ingresos y fijos");
    push("proximos", "#/proximos", "Por venir");
    push("deudas", "#/deudas", "Pasivos", "Mínimos y fechas");
    push("simulador", "#/simulador", "Simulador", "Estrategia de pago");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mensual", monthLabel);
  }

  if (onCuentas) {
    push("equity", "#/equity", "Capital propio", "Inversiones + ahorros");
    push("equity-ahorros", "#/equity#ahorros", "Ahorros (yield)", "Capital propio");
    push("balance", "#/balance", "Balance general");
    push("transfer", "#/cuentas#transferencia", "Ir a transferencia");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mensual", monthLabel);
  }

  if (onEquity) {
    push("cuentas", "#/cuentas", "Cuentas", "Líquido");
    push("cuentas-transfer", "#/cuentas#transferencia", "Transferir líquido");
    push("balance", "#/balance", "Balance general");
    push("prop", "#/prop-firms", "Mesas de fondeo");
    if (monthId) push("mes-ahorro", `#/mes/${monthId}`, "Ahorro en Mensual", monthLabel);
  }

  if (onBalance) {
    push("cuentas", "#/cuentas", "Cuentas");
    push("equity", "#/equity", "Capital propio");
    push("deudas", "#/deudas", "Pasivos");
    push("prop", "#/prop-firms", "Mesas de fondeo");
    push("resumen", "#/", "Panorama");
  }

  if (onProp) {
    push("equity", "#/equity", "Capital propio", "Patrimonio productivo");
    push("balance", "#/balance", "Balance general");
    push("cuentas", "#/cuentas", "Cuentas");
    if (monthId) push("mes", `#/mes/${monthId}`, "Anotar en Mensual", monthLabel);
  }

  if (onDeudas) {
    push("simulador", "#/simulador", "Simulador");
    push("cheque", "#/cheque", "Mi nómina", "Pago extra y liquidez");
    push("proximos", "#/proximos", "Por venir");
    push("presupuesto", "#/presupuesto", "Presupuesto");
    push("balance", "#/balance", "Balance general");
    if (monthId) push("mes", `#/mes/${monthId}`, "Pagos en Mensual", monthLabel);
  }

  if (onProximos) {
    push("deudas", "#/deudas", "Pasivos", "Día límite");
    push("presupuesto", "#/presupuesto", "Presupuesto", "Día de pago");
    push("cheque", "#/cheque", "Mi nómina", "Hasta el cobro");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mensual", monthLabel);
  }

  if (onSimulador) {
    push("deudas", "#/deudas", "Pasivos");
    push("cheque", "#/cheque", "Mi nómina", "Pago único y margen");
    push("balance", "#/balance", "Balance general");
    push("detalle", "#/detalle", "Movimientos");
  }

  if (onResumen || onDetalle) {
    push("mes", monthId ? `#/mes/${monthId}` : "#/mes", "Mensual", monthLabel);
    push("presupuesto", "#/presupuesto", "Presupuesto");
    push("cheque", "#/cheque", "Mi nómina", "Disponible hasta cobrar");
    push("balance", "#/balance", "Balance general");
    push("equity", "#/equity", "Capital propio", "Patrimonio productivo");
    push("equity-ahorros", "#/equity#ahorros", "Ahorros (yield)", "Capital propio");
    push("deudas", "#/deudas", "Pasivos");
    push("proximos", "#/proximos", "Por venir");
  }

  if (onAnual) {
    push("mes", monthId ? `#/mes/${monthId}` : "#/mes", "Mensual activo", monthLabel);
    push("resumen", "#/", "Panorama");
    push("balance", "#/balance", "Balance general");
  }

  if (path.startsWith("/ajustes")) {
    push("ayuda", "#/ayuda", "Guía");
    push("categorias", "#/categorias", "Categorías");
    push("resumen", "#/", "Panorama");
  }

  return links;
}

/**
 * Full Conexiones catalog for Configuración — one group per page context.
 * @returns {{ id: string, title: string, route: string, links: DataLink[] }[]}
 */
export function buildAllDataLinkGroups(state) {
  const monthId = state?.activeMonth?.id;
  const contexts = [
    { id: "resumen", title: "Panorama / Movimientos", route: "/" },
    { id: "mes", title: "Mensual", route: monthId ? `/mes/${monthId}` : "/mes" },
    { id: "semana", title: "Semana", route: monthId ? `/mes/${monthId}/semana/1` : "/mes" },
    { id: "presupuesto", title: "Presupuesto", route: "/presupuesto/1" },
    { id: "cheque", title: "Mi nómina", route: "/cheque" },
    { id: "cuentas", title: "Cuentas", route: "/cuentas" },
    { id: "equity", title: "Capital propio", route: "/equity" },
    { id: "balance", title: "Balance general", route: "/balance" },
    { id: "prop", title: "Mesas de fondeo", route: "/prop-firms" },
    { id: "deudas", title: "Pasivos", route: "/deudas" },
    { id: "proximos", title: "Por venir", route: "/proximos" },
    { id: "simulador", title: "Simulador", route: "/simulador" },
    { id: "anual", title: "Anual", route: "/anual" },
  ];

  return contexts
    .map((ctx) => ({
      ...ctx,
      links: buildDataLinks(ctx.route, state),
    }))
    .filter((ctx) => ctx.links.length > 0);
}
