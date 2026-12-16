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
    push("proximos", "#/proximos", "Próximos pagos");
    push("cheque", "#/cheque", "Mi cheque", "Disponible hasta cobrar");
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
    push("cheque", "#/cheque", "Mi cheque", "Plan semanal de liquidez");
    push("proximos", "#/proximos", "Próximos pagos");
    push("deudas", "#/deudas", "Deudas");
  }

  if (onCheque) {
    push("cuentas", "#/cuentas", "Cuentas", "Saldo líquido");
    push("presupuesto", "#/presupuesto", "Presupuesto", "Ingresos y fijos");
    push("proximos", "#/proximos", "Próximos pagos");
    push("deudas", "#/deudas", "Deudas", "Mínimos y fechas");
    push("simulador", "#/simulador", "Simulador", "Estrategia de pago");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mes", monthLabel);
  }

  if (onCuentas) {
    push("equity", "#/equity", "Equity", "Inversiones + ahorros");
    push("equity-ahorros", "#/equity#ahorros", "Ahorros (yield)", "Equity");
    push("balance", "#/balance", "Balance");
    push("transfer", "#/cuentas#transferencia", "Ir a transferencia");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mes", monthLabel);
  }

  if (onEquity) {
    push("cuentas", "#/cuentas", "Cuentas", "Líquido");
    push("cuentas-transfer", "#/cuentas#transferencia", "Transferir líquido");
    push("balance", "#/balance", "Balance");
    push("prop", "#/prop-firms", "Prop firms");
    if (monthId) push("mes-ahorro", `#/mes/${monthId}`, "Ahorro en Mes", monthLabel);
  }

  if (onBalance) {
    push("cuentas", "#/cuentas", "Cuentas");
    push("equity", "#/equity", "Equity");
    push("deudas", "#/deudas", "Deudas");
    push("prop", "#/prop-firms", "Prop firms");
    push("resumen", "#/", "Resumen");
  }

  if (onProp) {
    push("equity", "#/equity", "Equity", "Patrimonio productivo");
    push("balance", "#/balance", "Balance");
    push("cuentas", "#/cuentas", "Cuentas");
    if (monthId) push("mes", `#/mes/${monthId}`, "Anotar en Mes", monthLabel);
  }

  if (onDeudas) {
    push("simulador", "#/simulador", "Simulador");
    push("cheque", "#/cheque", "Mi cheque", "Pago extra y liquidez");
    push("proximos", "#/proximos", "Próximos pagos");
    push("presupuesto", "#/presupuesto", "Presupuesto");
    push("balance", "#/balance", "Balance");
    if (monthId) push("mes", `#/mes/${monthId}`, "Pagos en Mes", monthLabel);
  }

  if (onProximos) {
    push("deudas", "#/deudas", "Deudas", "Día límite");
    push("presupuesto", "#/presupuesto", "Presupuesto", "Día de pago");
    push("cheque", "#/cheque", "Mi cheque", "Hasta el cobro");
    if (monthId) push("mes", `#/mes/${monthId}`, "Mes", monthLabel);
  }

  if (onSimulador) {
    push("deudas", "#/deudas", "Deudas");
    push("cheque", "#/cheque", "Mi cheque", "Pago único y margen");
    push("balance", "#/balance", "Balance");
    push("detalle", "#/detalle", "Vista detallada");
  }

  if (onResumen || onDetalle) {
    push("mes", monthId ? `#/mes/${monthId}` : "#/mes", "Mes", monthLabel);
    push("presupuesto", "#/presupuesto", "Presupuesto");
    push("cheque", "#/cheque", "Mi cheque", "Disponible hasta cobrar");
    push("balance", "#/balance", "Balance");
    push("equity", "#/equity", "Equity", "Patrimonio productivo");
    push("equity-ahorros", "#/equity#ahorros", "Ahorros (yield)", "Equity");
    push("deudas", "#/deudas", "Deudas");
    push("proximos", "#/proximos", "Próximos pagos");
  }

  if (onAnual) {
    push("mes", monthId ? `#/mes/${monthId}` : "#/mes", "Mes activo", monthLabel);
    push("resumen", "#/", "Resumen");
    push("balance", "#/balance", "Balance");
  }

  if (path.startsWith("/ajustes")) {
    push("ayuda", "#/ayuda", "Cómo usar");
    push("categorias", "#/categorias", "Categorías");
    push("resumen", "#/", "Resumen");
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
    { id: "resumen", title: "Resumen / Detalle", route: "/" },
    { id: "mes", title: "Mes", route: monthId ? `/mes/${monthId}` : "/mes" },
    { id: "semana", title: "Semana", route: monthId ? `/mes/${monthId}/semana/1` : "/mes" },
    { id: "presupuesto", title: "Presupuesto", route: "/presupuesto/1" },
    { id: "cheque", title: "Mi cheque", route: "/cheque" },
    { id: "cuentas", title: "Cuentas", route: "/cuentas" },
    { id: "equity", title: "Equity", route: "/equity" },
    { id: "balance", title: "Balance", route: "/balance" },
    { id: "prop", title: "Prop firms", route: "/prop-firms" },
    { id: "deudas", title: "Deudas", route: "/deudas" },
    { id: "proximos", title: "Próximos pagos", route: "/proximos" },
    { id: "simulador", title: "Simulador", route: "/simulador" },
    { id: "anual", title: "Resumen anual", route: "/anual" },
  ];

  return contexts
    .map((ctx) => ({
      ...ctx,
      links: buildDataLinks(ctx.route, state),
    }))
    .filter((ctx) => ctx.links.length > 0);
}
