import { CardDetailRows } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {WorkflowBar} from "../master/Master.jsx";
import { api, isClientStore } from "../api";
import { Edit } from "../ui";
import useSyncStatus from "../sync/useSyncStatus.js";
import { cuenta } from "../format";
import { cloudOnFor, collectGaps } from "../ayudaStats";
import DataHealth from "../DataHealth.jsx";
import TusDatos from "../TusDatos";
import "./ayuda.css";

export default function Ayuda({ state, save, inFrame = false }) {
  const sync = useSyncStatus();
  const cloudOn = isClientStore && cloudOnFor(sync);
  const storageLabel = !isClientStore ? "Servidor local" : cloudOn ? "En la nube con tu cuenta" : "Solo en este navegador";
  const gaps = collectGaps(state);
  const incomplete = state.debts.rows.filter((debt) => debt.incomplete);
  return (
    <main className="tower help ayuda-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas</p>
          <h1>Guía</h1>
        </div>
        <p className="sub tower-brief">Los campos en amarillo los escribes tú; el resto se calcula solo</p>
      </header>
      <WorkflowBar />

      <section className="ops-strip ops-strip-compact" aria-label="Estado de ayuda">
        <ExpandableCard as="article" className={`ops-cell ${gaps.length ? "ops-warn" : "ops-good"}`} label="datos que faltan" summary={<>
          <div className="ops-label">Datos que faltan</div>
          <div className="ops-value">{gaps.length}</div>
          <div className="ops-meta">{gaps.length ? "La lista está abajo" : "Todo completo"}</div>
        </>} details={<CardDetailRows rows={gaps.map(gap=>[gap.text,<a href={gap.href}>{gap.link}</a>])} empty="No faltan datos en este checklist."/>}/>
        <ExpandableCard as="article" className="ops-cell" label="hogar" summary={<>
          <div className="ops-label">Hogar</div>
          <div className="ops-value ops-value-sm">{state.household.name || "—"}</div>
          <div className="ops-meta">{storageLabel}</div>
        </>} details={<CardDetailRows rows={[[state.household.name||"Sin nombre",storageLabel]]} note="El estado describe este hogar, no implica una copia sincronizada si el servicio no está activo."/>}/>
        <ExpandableCard as="article" className="ops-cell" label="mes activo" summary={<>
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">{state.dashboard.freeLabel ? `Sin deudas cerca de ${state.dashboard.freeLabel}` : "—"}</div>
        </>} details={<CardDetailRows rows={state.activeMonth?[[state.activeMonth.label,state.activeMonth.kind==="plan"?"Plan":"Historial"]]:[]} href="#/mes" link="Revisar meses →"/>}/>
        <ExpandableCard as="article" className={`ops-cell ${incomplete.length ? "ops-warn" : "ops-good"}`} label="deudas incompletas" summary={<>
          <div className="ops-label">Deudas incompletas</div>
          <div className="ops-value">{incomplete.length}</div>
          <div className="ops-meta">Les falta saldo, interés, mínimo o día</div>
        </>} details={<CardDetailRows rows={incomplete.map(debt=>[debt.name||"Deuda sin nombre","Faltan datos del acreedor"])} href="#/deudas" link="Revisar Pasivos →"/>}/>
      </section>

      <section className="traffic-board" aria-label="Checklist rápido">
        <span className={`traffic-chip ${gaps.length ? "traffic-warn" : "traffic-ok"}`}>{gaps.length ? (gaps.length === 1 ? "Falta 1 dato" : `Faltan ${gaps.length} datos`) : "Nada falta"}</span>
        <span className={`traffic-chip ${incomplete.length ? "traffic-warn" : "traffic-ok"}`}>{incomplete.length ? cuenta(incomplete.length, "deuda incompleta", "deudas incompletas") : "Deudas completas"}</span>
        <span className={`traffic-chip ${cloudOn ? "traffic-ok" : ""}`}>{cloudOn ? "En la nube" : "Solo este aparato"}</span>
      </section>

      <ol>
        <li><a href="#/deudas">Pasivos</a>: anota el saldo, el interés al año (%), el pago mínimo y el día límite de cada deuda.</li>
        <li><a href="#/mes">Mes</a>: anota cada movimiento con el mismo nombre que la deuda o categoría, así se cuenta en el lugar correcto.</li>
        <li><a href="#/presupuesto">Presupuesto</a>: planea el mes completo o cada semana (1 a 4). Si un gasto fijo tiene día de pago, aparece en Próximos.</li>
        <li><a href="#/cheque">Cheque</a>: calcula cuánto puedes gastar por semana hasta tu próximo cobro. Es una prueba: no cambia tus datos.</li>
        <li><a href="#/simulador">Simulador</a>: prueba un pago extra al mes con Avalancha (primero el interés más alto) Bola de nieve (primero el saldo más chico) o Híbrida (saldo más chico y luego APR, con los saldos actuales).</li>
        <li>En Panorama, «Automático» usa el mes de hoy. Los meses viejos están en Mes y en Anual.</li>
        <li>El menú lateral agrupa las páginas en Flujo, Patrimonio y Herramientas, con atajos a páginas relacionadas. La lista completa de atajos está en <a href="#/ajustes">Ajustes</a>. El orden y lo que ocultas se guarda solo en este navegador.</li>
        <li>Atajos: <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">K</kbd> buscar página · <kbd className="kbd">n</kbd> ir a hoy · <kbd className="kbd">f</kbd> filtrar · <kbd className="kbd">⌘</kbd>/<kbd className="kbd">Ctrl</kbd><kbd className="kbd">Z</kbd> deshacer la última baja.</li>
      </ol>
      <h2 id="que-falta">Qué falta</h2>
      {gaps.length === 0 ? (
        <p className="suggest good">No falta nada.</p>
      ) : (
        gaps.map((gap) => (
          <p key={gap.key} className="suggest ayuda-gap">
            <span>{gap.text}</span>
            <a className="ayuda-gap-link" href={gap.href}>{gap.link}</a>
          </p>
        ))
      )}
      <DataHealth state={state} />
      <h2>Reglas</h2>
      <ul>
        <li>Un movimiento cuenta como pago de una deuda si está en la sección «Deuda» y se llama exactamente igual, también en el historial. Un gasto fijo o variable con ese nombre no la paga: Pasivos te lo señala para que lo cambies de sección.</li>
        <li>Si cambias el nombre de un gasto fijo, solo cambia ahí. Para cambiar el nombre de una deuda, hazlo en Pasivos.</li>
        <li>No anotes como pago suelto algo que ya está en un mes: se contaría dos veces.</li>
        <li>Si pagas menos que el interés del mes, la deuda no baja.</li>
        <li>El Simulador empieza el día 1 del mes que viene, paga primero los mínimos y luego el extra. Cuando una deuda se termina, su mínimo pasa a la siguiente.</li>
        <li>En «Solo mínimo» el dinero de una deuda terminada no pasa a otra. Una deuda sin pago mínimo nunca se termina ahí.</li>
      </ul>
      <h2>Este hogar</h2>
      <div className="month-row herramientas-controls">
        <label className="herramientas-field">
          <span className="muted">Nombre</span>
          <Edit label="Nombre del hogar" value={state.household.name} onSave={(value) => save(() => api.patchSettings({ householdName: value }))} />
        </label>
      </div>
      <p className="hint">
        <a href={inFrame ? "#/herramientas/ajustes#ajustes-datos" : "#/ajustes#ajustes-datos"}>También en Ajustes › Datos y respaldo</a>, junto a la sincronización.
      </p>
      <TusDatos state={state} save={save} resetHref={inFrame ? "#/herramientas/ajustes#zona-de-riesgo" : "#/ajustes#zona-de-riesgo"}/>
    </main>
  );
}
