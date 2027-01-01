import ExcelJS from "exceljs";
import { hora12 } from "../src/format.js";

// El APR se guarda como fracción (0.2499); en Excel se lee como porcentaje (PF-AUDIT-111).
const APR_FORMAT = "0.00%";
const aprColumn = (sheet, index) => sheet.getColumn(index).eachCell((cell, row) => { if (row > 1) cell.numFmt = APR_FORMAT; });

/** Marca ISO en UTC → fecha y hora locales con AM/PM, como en el panel. */
function marcaLocal(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const dos = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${dos(date.getMonth() + 1)}-${dos(date.getDate())} ${hora12(`${date.getHours()}:${dos(date.getMinutes())}`)}`;
}

function addSheet(workbook, name, headers, records) {
  const sheet = workbook.addWorksheet(name);
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  for (const record of records) sheet.addRow(record);
  sheet.columns.forEach((column) => {
    let width = 14;
    column.eachCell({ includeEmpty: true }, (cell) => {
      const length = cell.value == null ? 0 : String(cell.value).length;
      width = Math.min(42, Math.max(width, length + 2));
    });
    column.width = width;
  });
  return sheet;
}

export async function buildWorkbook(state) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Panel financiero";
  workbook.created = new Date();

  const dash = state.dashboard;
  const resumen = addSheet(workbook, "Resumen", ["Campo", "Valor"], [
    ["Hoy", state.today],
    ["Mes en uso", state.activeMonth?.label || ""],
    ["Ingreso del mes", dash.income],
    ["Gastos del mes", dash.expenses],
    ["Flujo neto", dash.flow],
    ["Ahorro del mes", dash.savings],
    ["Deuda total", dash.totalBalance],
    ["Pago mínimo mensual", dash.totalMin],
    ["APR promedio", dash.weightedApr],
    ["Interés del mes", dash.interestMonth],
    ["Libre de deudas", dash.freeLabel],
    ["Interés del simulador", dash.simulatorInterest],
    ["Por pagar en 15 días", dash.due15],
    ["Total pagado histórico", state.debts.totalPaid],
  ]);
  resumen.eachRow((row) => { if (row.getCell(1).value === "APR promedio") row.getCell(2).numFmt = APR_FORMAT; });

  const deudas = addSheet(workbook, "Deudas", [
    "Acreedor", "Tipo", "Balance original", "Balance actual", "APR", "Pago mínimo", "Día límite",
    "Pago este mes", "Interés mensual", "Estado del pago", "Total pagado", "Prioridad avalancha",
    "Prioridad bola de nieve", "Próximo vencimiento", "En colección", "Notas",
  ], state.debts.rows.map((debt) => [
    debt.name, debt.debtType, debt.originalBalance, debt.currentBalance, debt.apr, debt.minPayment, debt.dueDay,
    debt.paymentThisMonth, debt.monthlyInterest, debt.paymentStatus, debt.totalPaid, debt.avalancheRank,
    debt.snowballRank, debt.nextDue, debt.inCollection, debt.notes,
  ]));
  aprColumn(deudas, 5);

  const budgetRows = [];
  for (const group of ["ingreso", "fijo", "variable", "ahorro", "deuda"]) {
    for (const line of state.budget[group].lines) {
      budgetRows.push([group, line.name, line.week, line.monthlyAmount, line.dueDay, line.spent, line.difference, line.status]);
    }
  }
  addSheet(workbook, "Presupuesto", ["Grupo", "Categoría", "Semana", "Presupuesto", "Día de pago", "Gastado/Recibido", "Diferencia", "Estado"], budgetRows);

  const txns = [];
  for (const month of state.ledger) {
    for (const txn of month.transactions) {
      txns.push([month.month.label, month.month.kind, txn.week, txn.section, txn.name, txn.date, txn.amount, txn.notes, txn.paid ? "Sí" : "", txn.method, hora12(txn.time) || (txn.time ?? ""), state.accounts?.rows?.find((a) => a.id === txn.accountId)?.name || ""]);
    }
  }
  addSheet(workbook, "Movimientos", ["Mes", "Tipo de mes", "Semana", "Sección", "Nombre", "Fecha", "Monto", "Notas", "Pagado", "Método", "Hora", "Cuenta"], txns);

  const exclusions = state.reconciliationExclusions || [];
  if (exclusions.length) addSheet(workbook, "Revisión exclusiones", ["Estado", "Conservado ID", "Excluido ID", "Concepto", "Fecha", "Monto", "Motivo", "Registro de decisión", "Aviso"], exclusions.map(e=>[
    e.status === "active" ? "Excluido de los totales" : "No aplicado", e.keepId, e.excludeId, e.exclude?.name ?? "", e.exclude?.date ?? "", e.exclude?.amount ?? "", e.reason, marcaLocal(e.at), e.blocker || ""
  ]));

  const simulador = addSheet(workbook, "Simulador", [
    "Orden", "Deuda", "Balance", "APR", "Pago mínimo", "Mes estrategia", "Fecha estrategia", "Interés estrategia",
    "Mes solo mínimo", "Fecha solo mínimo", "Interés solo mínimo",
  ], state.simulator.rows.map((row, index) => [
    index + 1, row.name, row.balance, row.apr, row.minPayment, row.payoff, row.payoffLabel, row.interest,
    row.minimumPayoff, row.minimumPayoffLabel, row.minimumInterest,
  ]));
  aprColumn(simulador, 4);

  addSheet(workbook, "Resumen anual", ["Mes", "Ingreso", "Fijos", "Variables", "Ahorro", "Deudas", "Flujo", "Con datos"], [
    ...state.annual.rows.map((row) => [row.label, row.ingreso, row.fijo, row.variable, row.ahorro, row.deuda, row.flow, row.hasData ? "Sí" : "No"]),
    ...state.annual.history.map((row) => [row.label, row.ingreso, "", "", row.ahorro, "", row.flow, "Historial"]),
  ]);

  addSheet(workbook, "Próximos pagos", ["Fecha", "Días", "Concepto", "Tipo", "Monto", "Estado", "Abonado", "Saldo", "Nota"], state.upcoming.rows.map((row) => [
    row.date, row.days, row.name, row.type, row.amount, row.status, row.paid, row.remaining, row.note,
  ]));

  addSheet(workbook, "Categorías", ["Grupo", "Nombre"], state.categories.map((category) => [category.group, category.name]));

  addSheet(workbook, "Pagos manuales", ["Deuda", "Fecha", "Monto", "Notas"], (state.manualPayments || []).map((payment) => [
    payment.debtName, payment.date, payment.amount, payment.notes,
  ]));

  const buffer = await workbook.xlsx.writeBuffer();
  // Pages and the isolated offline preview have no Node Buffer global.
  // ExcelJS already returns binary data consumable by a browser Blob.
  return typeof Buffer === "undefined" ? buffer : Buffer.from(buffer);
}
