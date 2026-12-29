import { useMemo, useState } from "react";
import { fecha, money } from "./format";
import { buildMonthReport, monthPageHref, monthReportShareText } from "./monthReport.js";
import "./monthReport.css";

function Figure({ label, value, hint }) {
  return (
    <article className="month-report-figure">
      <div className="month-report-label">{label}</div>
      <div className="month-report-value">{money(value)}</div>
      {hint ? <div className="month-report-hint">{hint}</div> : null}
    </article>
  );
}

export default function MonthReport({ state, route, inFrame = false }) {
  const report = useMemo(() => buildMonthReport(state, route), [state, route]);
  const [shareNote, setShareNote] = useState("");
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const backHref = monthPageHref(report.month?.id, inFrame);
  const anualHref = inFrame ? "#/metas/anual" : "#/anual";

  async function shareReport() {
    const text = monthReportShareText(report);
    try {
      await navigator.share({ title: report.title, text, url: window.location.href });
      setShareNote("Reporte compartido.");
    } catch (error) {
      if (error?.name === "AbortError") return;
      setShareNote("No se pudo compartir el reporte.");
    }
  }

  if (report.empty) {
    return (
      <main className="tower month-report" data-month-report="">
        <header className="tower-head">
          <div>
            <p className="tower-eyebrow">Flujo de dinero</p>
            <h1>Reporte del mes</h1>
          </div>
          <p className="sub tower-brief">No hay un mes para armar el reporte.</p>
        </header>
        <p className="month-report-back">
          <a href={backHref}>Volver al mes</a>
        </p>
      </main>
    );
  }

  const summary = report.summary;
  const budget = report.budget;

  return (
    <main className="tower month-report" data-month-report={report.month.id}>
      <header className="tower-head month-report-head">
        <div>
          <p className="tower-eyebrow">Flujo de dinero</p>
          <h1>{report.title}</h1>
        </div>
        <p className="sub tower-brief">
          Solo lectura · {report.month.kind === "history" ? "Historial" : "Plan"} · cifras de Mes, Presupuesto y Pasivos
        </p>
      </header>

      <div className="month-report-actions">
        <a className="button ghost" href={backHref}>Volver al mes</a>
        <a className="button ghost" href={anualHref}>Anual</a>
        <button type="button" className="button" onClick={() => window.print()}>
          Imprimir / Guardar PDF
        </button>
        {canShare ? (
          <button type="button" className="button ghost" onClick={() => { shareReport(); }}>
            Compartir
          </button>
        ) : null}
      </div>
      {shareNote ? <p className="hint" role="status">{shareNote}</p> : null}

      <section className="month-report-summary" aria-label="Resumen del mes">
        <h2>Resumen del mes</h2>
        {report.unknownMovementAmounts || report.provisionalMovementAmounts ? (
          <p className="hint">Importes provisionales: {[
            report.unknownMovementAmounts ? `${report.unknownMovementAmounts} sin importe numérico no incluidos` : "",
            report.provisionalMovementAmounts ? `${report.provisionalMovementAmounts} legados por revisar` : "",
          ].filter(Boolean).join(" · ")}.</p>
        ) : null}
        <div className="month-report-figures">
          <Figure label="Ingreso" value={summary.ingreso} />
          <Figure label="Fijos" value={summary.fijo} />
          <Figure label="Variables" value={summary.variable} />
          <Figure label="Ahorro" value={summary.ahorro} />
          <Figure label="Pago de deuda" value={summary.deuda} />
          <Figure label="Sobrante" value={summary.flow} hint={summary.flow < 0 ? "Sale más de lo que entra" : "Ingreso menos todo lo demás"} />
        </div>
      </section>

      {report.sections.map((section) => (
        <section className="month-report-section" key={section.id} aria-labelledby={`reporte-${section.id}`}>
          <h2 id={`reporte-${section.id}`}>{section.title}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th>Movimientos</th>
                  <th>Monto</th>
                </tr>
              </thead>
              <tbody>
                {section.rows.length === 0 ? (
                  <tr>
                    <td colSpan={3}>Sin movimientos en esta sección.</td>
                  </tr>
                ) : section.rows.map((row) => (
                  <tr key={row.name}>
                    <td>{row.name}</td>
                    <td className="num">{row.count}</td>
                    <td className="num">{money(row.amount)}</td>
                  </tr>
                ))}
                <tr className="table-total">
                  <td><strong>Total</strong></td>
                  <td className="num">{section.rows.reduce((sum, row) => sum + row.count, 0)}</td>
                  <td className="num" data-report-section={section.id}>{money(section.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section className="month-report-section" aria-labelledby="reporte-presupuesto">
        <h2 id="reporte-presupuesto">Presupuesto contra real</h2>
        <p className="hint">
          Planeado {money(budget.planned)} · Gastado {money(budget.spent)} · {budget.unknownAmounts || report.unknownMovementAmounts || report.provisionalMovementAmounts ? `margen conocido ${money(budget.left)} · por confirmar` : budget.left < 0 ? `te pasaste ${money(-budget.left)}` : `quedan ${money(budget.left)}`}
        </p>
        {!report.isActive ? <p className="hint">El presupuesto actual se compara con lo registrado en el mes seleccionado; no es una copia histórica del presupuesto.</p> : null}
        {budget.unknownAmounts ? <p className="hint">{budget.unknownAmounts} líneas sin importe numérico · plan provisional.</p> : null}
        <p className="hint">
          Ingreso planeado {money(budget.incomePlanned)} · Recibido {money(budget.incomeActual)}
        </p>
        {budget.groups.map((group) => (
          <div className="month-report-budget-group" key={group.id}>
            <h3>{group.title}</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Línea</th>
                    <th>Plan</th>
                    <th>Real</th>
                    <th>Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  {group.lines.length === 0 ? (
                    <tr><td colSpan={4}>Sin líneas todavía.</td></tr>
                  ) : group.lines.map((line) => (
                    <tr key={line.id}>
                      <td>{line.name}{line.week ? ` · semana ${line.week}` : ""}</td>
                      <td className="num">{money(line.amount)}</td>
                      <td className="num">{money(line.spent)}</td>
                      <td className="num">{line.difference == null ? "—" : money(line.difference)}</td>
                    </tr>
                  ))}
                  <tr className="table-total">
                    <td><strong>Total</strong></td>
                    <td className="num">{money(group.amount)}</td>
                    <td className="num" data-report-budget={group.id}>{money(group.spent)}</td>
                    <td className="num">{money(group.difference)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {budget.unplanned?.rows?.length ? (
          <p className="hint">
            Sin línea de presupuesto: {budget.unplanned.rows.map((row) => `${row.name || "Sin nombre"} ${money(row.amount)}`).join(" · ")}
          </p>
        ) : null}
      </section>

      <section className="month-report-section" aria-labelledby="reporte-deudas">
        <h2 id="reporte-deudas">Estado de pagos de deudas</h2>
        <p className="hint">Pagado este mes {money(report.debtsPaidThisMonth)}</p>
        {!report.isCurrentMonth ? <p className="hint">Pagos atribuidos al mes seleccionado. Saldos, mínimos y estado corresponden a la situación actual.</p> : null}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Deuda</th>
                <th>Saldo</th>
                <th>Mínimo</th>
                <th>Este mes</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {report.debts.length === 0 ? (
                <tr><td colSpan={5}>No hay deudas registradas.</td></tr>
              ) : report.debts.map((debt) => (
                <tr key={debt.id}>
                  <td>{debt.name}</td>
                  <td className="num">{money(debt.balance)}</td>
                  <td className="num">{money(debt.minPayment)}</td>
                  <td className="num" data-report-debt={debt.id}>{money(debt.paidThisMonth)}</td>
                  <td data-report-debt-status={debt.id}>{debt.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="month-report-section" aria-labelledby="reporte-pendientes">
        <h2 id="reporte-pendientes">Pendientes del mes</h2>
        {report.pending.length === 0 ? (
          <p className="hint">Nada pendiente en este mes.</p>
        ) : (
          <ul className="month-report-list">
            {report.pending.map((item) => (
              <li key={`${item.kind}-${item.id}`}>
                {item.date ? `${fecha(item.date)} · ` : ""}{item.text}
                {item.amount != null ? ` · ${money(item.amount)}` : " · Importe por confirmar"}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="month-report-section" aria-labelledby="reporte-notas">
        <h2 id="reporte-notas">Notas del mes</h2>
        {report.notes.length === 0 ? (
          <p className="hint">No hay notas en este mes.</p>
        ) : (
          <ul className="month-report-list">
            {report.notes.map((note) => (
              <li key={`${note.kind}-${note.id}`}>
                {note.date ? `${fecha(note.date)} · ` : ""}
                <strong>{note.title}</strong>
                {": "}
                {note.text}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
