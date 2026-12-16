import { api, isClientStore } from "../api";
import { Edit } from "../ui";

async function downloadJson() {
  const model = isClientStore && api.exportModel ? api.exportModel() : null;
  if (!model) {
    window.location.href = "/api/export.json";
    return;
  }
  const blob = new Blob([JSON.stringify(model, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "panel-financiero.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function downloadXlsx() {
  if (!isClientStore) {
    window.location.href = "/api/export.xlsx";
    return;
  }
  const { buildWorkbook } = await import("../../server/export.js");
  const state = await api.state();
  const buffer = await buildWorkbook(state);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "panel-financiero.xlsx";
  link.click();
  URL.revokeObjectURL(url);
}

export default function Ayuda({ state, save }) {
  const gaps = [];
  const incomplete = state.debts.rows.filter((debt) => debt.incomplete);
  if (incomplete.length) gaps.push(`Deudas incompletas: ${incomplete.map((debt) => debt.name).join(", ")}. Falta balance, APR, pago mínimo o día límite.`);
  const noDue = state.budget.fijo.lines.filter((line) => line.dueDay == null);
  if (noDue.length) gaps.push(`Gastos fijos sin día de pago: ${noDue.map((line) => line.name).join(", ")}.`);
  for (const [group, title] of [["ingreso", "ingresos"], ["variable", "variables"], ["ahorro", "ahorro"], ["deuda", "pago de deuda"]]) {
    if (state.budget[group].lines.length === 0) gaps.push(`El presupuesto de ${title} está vacío.`);
  }
  if (state.settings.emergencyFund == null) gaps.push("El fondo de emergencia está vacío. Se llena en Detalle.");
  if (state.dashboard.income === 0) gaps.push(`El mes en uso (${state.activeMonth?.label || "—"}) todavía no tiene ingresos.`);

  return (
    <main className="tower help ayuda-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas · torre</p>
          <h1>Cómo usar</h1>
        </div>
        <p className="sub tower-brief">Lo amarillo se edita. Lo demás se calcula. No hay fórmulas que tocar.</p>
      </header>

      <section className="ops-strip ops-strip-compact" aria-label="Estado de ayuda">
        <article className={`ops-cell ${gaps.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Huecos</div>
          <div className="ops-value">{gaps.length}</div>
          <div className="ops-meta">{gaps.length ? "Revisar abajo" : "Todo listo"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Hogar</div>
          <div className="ops-value ops-value-sm">{state.household.name || "—"}</div>
          <div className="ops-meta">{isClientStore ? "Pages · localStorage" : "Servidor local"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">Libre {state.dashboard.freeLabel}</div>
        </article>
        <article className={`ops-cell ${incomplete.length ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Deudas incompletas</div>
          <div className="ops-value">{incomplete.length}</div>
          <div className="ops-meta">Balance / APR / mín / día</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Checklist rápido">
        <span className={`traffic-chip ${gaps.length ? "traffic-warn" : "traffic-ok"}`}>Huecos {gaps.length}</span>
        <span className={`traffic-chip ${incomplete.length ? "traffic-warn" : "traffic-ok"}`}>Incompletas {incomplete.length}</span>
        <span className="traffic-chip">{isClientStore ? "Pages" : "API local"}</span>
      </section>

      <ol>
        <li>En <a href="#/deudas">Deudas</a> llena balance actual, APR, pago mínimo y día límite. El APR se escribe en por ciento: 21 es 21%.</li>
        <li>En <a href="#/mes">Mes</a> anota ingresos, gastos, ahorro y pagos. El nombre tiene que coincidir con la deuda o la categoría para que sume.</li>
        <li>En <a href="#/presupuesto">Presupuesto</a> planea ingresos y gastos por mes o por semana (1–4). En fijos, el día de pago entra a Próximos pagos.</li>
        <li>En <a href="#/simulador">Simulador</a> cambia el pago extra y la estrategia. Avalancha ataca el APR más alto. Bola de nieve ataca el balance más chico.</li>
        <li>AUTO en Resumen es el mes de hoy. El historial no se elige ahí: se abre desde Mes o Resumen anual.</li>
        <li>Atajos: <kbd className="kbd">Ctrl</kbd>/<kbd className="kbd">⌘</kbd><kbd className="kbd">K</kbd> o <kbd className="kbd">/</kbd> salto rápido · <kbd className="kbd">n</kbd> captura de hoy · <kbd className="kbd">f</kbd> buscar en Mes/Semana/Día. Exporta CSV desde Mes o Balance.</li>
      </ol>
      <h2>Qué falta por llenar</h2>
      {gaps.length === 0 ? <p className="suggest good">No hay huecos pendientes.</p> : gaps.map((gap) => <p key={gap} className="suggest">{gap}</p>)}
      <h2>Reglas que vienen del libro</h2>
      <ul>
        <li>Un pago cuenta para una deuda si el nombre es exactamente el mismo, en cualquier sección del mes y también en el historial.</li>
        <li>Por eso el carro de septiembre y octubre, anotado como gasto fijo, entra en el total pagado.</li>
        <li>Si renombras una categoría de gastos fijos, solo se renombran los movimientos de esa sección. El total de la deuda no se mueve con ese cambio. Para renombrar la deuda, hazlo en Deudas: ahí sí viajan todos los movimientos con ese nombre.</li>
        <li>El registro de pagos sueltos suma otra vez. Úsalo solo si el pago no está en ningún mes.</li>
        <li>Si el pago del mes no cubre el interés, esa deuda no baja.</li>
        <li>El simulador empieza el día 1 del mes siguiente y reparte el extra después de los mínimos. Un mínimo que sobra, porque la deuda ya se pagó, pasa a la siguiente.</li>
        <li>Pagando solo el mínimo, ese sobrante no se reasigna. Una deuda sin pago mínimo no se liquida.</li>
      </ul>
      <h2>Este hogar</h2>
      <div className="month-row">
        <span>Nombre</span>
        <span style={{ width: 220 }}>
          <Edit label="Nombre del hogar" value={state.household.name} onSave={(value) => save(() => api.patchSettings({ householdName: value }))} />
        </span>
      </div>
      <p>
        {isClientStore
          ? "En GitHub Pages los datos empiezan con la semilla del libro y se guardan en este navegador (localStorage). Sin cuentas ni cobro. Si borras los datos del sitio, vuelve la semilla."
          : "Esta versión es de un solo hogar en este servidor, sin cuentas ni cobro. Los datos quedan en la base local y cada tabla ya lleva el hogar, para poder separar cuentas más adelante."}
      </p>
      <div className="gap">
        <button type="button" className="button" onClick={() => downloadXlsx().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar Excel
        </button>
        <button type="button" className="button ghost" onClick={() => downloadJson().catch((error) => alert(error.message || "No se pudo exportar"))}>
          Descargar JSON
        </button>
        {isClientStore ? (
          <button
            type="button"
            className="button ghost"
            onClick={() => {
              if (!window.confirm("¿Volver a la semilla del libro? Se pierden los cambios de este navegador.")) return;
              save(() => Promise.resolve(api.resetToSeed()));
            }}
          >
            Restaurar semilla
          </button>
        ) : null}
      </div>
    </main>
  );
}
