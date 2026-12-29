import { useId, useRef, useState } from "react";
import { leerMonto } from "../../server/fieldParsers.js";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { RETO_DIAS } from "../../server/retosSettings.js";
import { hrefOf } from "./routes.js";
import { expenseCategories, money, shortDate } from "./simpleModel.js";
import {
  agregarEspera,
  crearReto,
  decidirEspera,
  dejarReto,
  listaEspera,
  listaRetos,
  sugerenciaReto,
} from "./conducta.js";

const ESTADO_RETO = {
  "en-curso": { label: "En curso", tone: "" },
  "por-empezar": { label: "Por empezar", tone: "" },
  logrado: { label: "Logrado", tone: "is-good" },
  roto: { label: "Se rompió", tone: "is-bad" },
  dejado: { label: "Dejado", tone: "" },
  "sin-datos": { label: "Terminado", tone: "" },
};

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function detalleReto(reto, p) {
  if (p.estado === "dejado") return `Lo dejaste. Empezó el ${shortDate(reto.inicio)}.`;
  if (p.estado === "sin-datos") {
    if (p.motivo === "gastos-incompletos") return `Terminó el ${shortDate(p.fin)}. Al menos ${money(p.gastado)} registrados; faltan datos de gasto para confirmar el resultado.`;
    if (p.motivo === "cierres-incompletos") return `Terminó el ${shortDate(p.fin)}. ${plural(p.sinMarca, "día sin cerrar", "días sin cerrar")}; resultado por confirmar.`;
    return `Terminó el ${shortDate(p.fin)}.`;
  }
  if (p.estado === "por-empezar") return `Empieza en ${plural(p.empiezaEn, "día", "días")}.`;
  if (reto.tipo === "categoria") {
    const base = `${p.incompletos ? "Al menos " : ""}${money(p.gastado)} de ${money(p.limite)} en ${reto.categoria}`;
    if (p.estado === "roto") return `${base}. Te pasaste del tope.`;
    if (p.estado === "logrado") return `${base}. Terminó el ${shortDate(p.fin)}.`;
    if (p.incompletos) return `${base} · restante por confirmar; faltan datos de gasto · ${plural(p.faltan, "día", "días")}.`;
    return `${base} · te quedan ${money(p.restante)} y ${plural(p.faltan, "día", "días")}.`;
  }
  const sinMarca = p.sinMarca ? ` · ${plural(p.sinMarca, "día", "días")} sin cerrar` : "";
  if (p.estado === "roto") return `Se rompió el ${shortDate(p.rotoEl)} (día impulsivo en Cierre)${sinMarca}.`;
  if (p.estado === "logrado") return `${plural(p.limpios, "día planeado", "días planeados")}${sinMarca}. Terminó el ${shortDate(p.fin)}.`;
  return `Día ${p.dia} de ${p.dias} · ${plural(p.limpios, "día limpio", "días limpios")}${sinMarca}.`;
}

function tituloReto(reto) {
  return reto.tipo === "categoria"
    ? `Tope de ${money(reto.limite)} en ${reto.categoria} · ${reto.dias} días`
    : `${reto.dias} días sin gastos impulsivos`;
}

/**
 * Hoy › Retos. Guarda solo lo que decides (retos y la lista de 48 h) en tus
 * ajustes. Nunca anota un gasto: si decides comprar, lo anotas en Anotar.
 */
export default function Retos({ state, save, onQuickAdd }) {
  const now = new Date();
  const retos = listaRetos(state);
  const espera = listaEspera(state, now);
  const sugerencia = sugerenciaReto(state);
  const categories = expenseCategories(state);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ tipo: "sin-impulsos", dias: 7, categoria: "", limite: "" });
  const [want, setWant] = useState({ nombre: "", monto: "" });
  const [capProblem,setCapProblem]=useState(""),[wantProblem,setWantProblem]=useState("");
  const capProblemId=useId(),wantProblemId=useId(),capRef=useRef(null),wantRef=useRef(null);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const guardar = async (build) => {
    setBusy(true);
    try {
      await save(async () => api.patchSettings({ retos: build() }));
      return true;
    } catch {
      return false; // save() enseña el error.
    } finally {
      setBusy(false);
    }
  };

  const empezar = async (event) => {
    event.preventDefault();
    const picked = categories.find((option) => `${option.group}:${option.name}` === form.categoria) || null;
    const parsed=form.tipo==="categoria"?leerMonto(form.limite):{value:null,error:""};
    if(form.tipo==="categoria"&&(parsed.error||parsed.value==null)){
      setCapProblem(parsed.error||"Escribe un monto para el reto");capRef.current?.focus();return;
    }
    setCapProblem("");
    const ok = await guardar(() => crearReto(state, form.tipo === "categoria"
      ? { tipo: "categoria", dias: form.dias, categoria: picked?.name, seccion: picked?.group || "variable", limite: parsed.value }
      : { tipo: "sin-impulsos", dias: form.dias }));
    if (ok) setForm({ tipo: "sin-impulsos", dias: 7, categoria: "", limite: "" });
  };

  const esperar = async (event) => {
    event.preventDefault();
    if (!want.nombre.trim()) return;
    const parsed=leerMonto(want.monto);
    if(parsed.error){setWantProblem(parsed.error);wantRef.current?.focus();return;}
    setWantProblem("");
    const ok = await guardar(() => agregarEspera(state, { nombre: want.nombre, monto: parsed.value }, new Date()));
    if (ok) setWant({ nombre: "", monto: "" });
  };

  const activos = retos.filter(({ progreso }) => progreso.estado === "en-curso" || progreso.estado === "por-empezar");
  const pasados = retos.filter(({ progreso }) => !(progreso.estado === "en-curso" || progreso.estado === "por-empezar"));
  const canStart = form.tipo === "sin-impulsos" || (form.categoria && form.limite !== "");

  return (
    <div className="s-stack s-retos">
      <div className="s-page-actions">
        <p className="s-muted">Retos cortos y una lista de espera de 48 horas antes de comprar. Nada de aquí es gasto hasta que lo anotas en Anotar.</p>
      </div>

      {sugerencia ? (
        <section className="s-card s-reto-sugerido" aria-labelledby="s-reto-sug">
          <header className="s-card-head"><h2 id="s-reto-sug">Reto sugerido</h2></header>
          <p>
            {sugerencia.motivo === "subio"
              ? <>Esta semana van <strong>{money(sugerencia.semana)}</strong> en {sugerencia.categoria}; tu semana normal es {money(sugerencia.promedio)}.</>
              : <>{sugerencia.categoria} ya se pasó del plan este mes.</>}
            {" "}Prueba 7 días con tope de {money(sugerencia.limite)}.
          </p>
          <div className="s-actions-inline">
            <button type="button" className="s-primary" disabled={busy} onClick={() => guardar(() => crearReto(state, { tipo: "categoria", dias: 7, categoria: sugerencia.categoria, seccion: sugerencia.seccion, limite: sugerencia.limite }))}>
              Empezar este reto
            </button>
          </div>
        </section>
      ) : null}

      <section className="s-card" aria-labelledby="s-retos-activos">
        <header className="s-card-head">
          <h2 id="s-retos-activos">Tus retos</h2>
          <a className="s-link" href={hrefOf("/hoy/patrones")}>Ver patrones →</a>
        </header>
        {activos.length ? (
          <ul className="s-list s-reto-list">
            {activos.map(({ reto, progreso }) => (
              <li key={reto.id}>
                <span className="s-list-main">
                  <strong>{tituloReto(reto)}</strong>
                  <small>{detalleReto(reto, progreso)}</small>
                  {progreso.estado === "en-curso" ? (
                    <div className="s-bar is-thin" role="img" aria-label={`Día ${progreso.dia} de ${progreso.dias}`}>
                      <span style={{ "--llena": `${Math.round((progreso.dia / progreso.dias) * 100)}%` }} />
                    </div>
                  ) : null}
                </span>
                <span className={`s-pill ${ESTADO_RETO[progreso.estado]?.tone || ""}`}>{ESTADO_RETO[progreso.estado]?.label}</span>
                <button type="button" className="s-ghost s-small s-reto-dejar" disabled={busy} onClick={() => guardar(() => dejarReto(state, reto.id))}>Dejar</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="s-empty">No tienes retos activos. Empieza uno abajo.</p>
        )}

        <form className="s-plan-form s-reto-form" onSubmit={empezar}>
          <div className="s-seg" role="group" aria-label="Tipo de reto">
            <button type="button" className={form.tipo === "sin-impulsos" ? "is-on" : ""} aria-pressed={form.tipo === "sin-impulsos"} onClick={() => {setCapProblem("");set({ tipo: "sin-impulsos" });}}>Sin impulsos</button>
            <button type="button" className={form.tipo === "categoria" ? "is-on" : ""} aria-pressed={form.tipo === "categoria"} onClick={() => set({ tipo: "categoria" })}>Tope en una categoría</button>
          </div>
          <label className="s-field">
            <span>Cuántos días</span>
            <select value={form.dias} onChange={(event) => set({ dias: Number(event.target.value) })}>
              {RETO_DIAS.map((dias) => <option key={dias} value={dias}>{dias} días</option>)}
            </select>
          </label>
          {form.tipo === "categoria" ? (
            <>
              <label className="s-field">
                <span>Categoría</span>
                <select value={form.categoria} onChange={(event) => set({ categoria: event.target.value })} required>
                  <option value="">Elige una</option>
                  {categories.map((option) => (
                    <option key={`${option.group}:${option.name}`} value={`${option.group}:${option.name}`}>{option.name}{option.group === "fijo" ? " (fijo)" : ""}</option>
                  ))}
                </select>
              </label>
              <label className="s-field">
                <span>Tope para todo el reto</span>
                <input ref={capRef} inputMode="decimal" value={form.limite} aria-invalid={Boolean(capProblem)} aria-describedby={capProblem?capProblemId:undefined} onChange={(event) => {setCapProblem("");set({ limite: event.target.value });}} placeholder="0" required />
                {capProblem?<span className="s-problem" role="alert" id={capProblemId}>{capProblem}</span>:null}
              </label>
            </>
          ) : null}
          <div className="s-actions">
            <BotonAccion type="submit" className="s-primary" ocupado={busy} textoOcupado="Empezando…" disabled={!canStart}>Empezar reto</BotonAccion>
          </div>
        </form>
      </section>

      <section className="s-card" aria-labelledby="s-espera-title">
        <header className="s-card-head">
          <h2 id="s-espera-title">Espera 48 horas</h2>
          {espera.noCompradas ? <span className="s-muted">Te ahorraste {money(espera.ahorrado)}</span> : null}
        </header>
        <p className="s-muted">Anota lo que te dan ganas de comprar. Pasadas 48 horas decides. Si lo compras, lo anotas en Anotar como cualquier gasto.</p>
        <form className="s-add-line" onSubmit={esperar}>
          <input aria-label="Qué quieres comprar" value={want.nombre} maxLength={80} onChange={(event) => setWant((w) => ({ ...w, nombre: event.target.value }))} placeholder="Tenis, audífonos…" />
          <input ref={wantRef} aria-label="Cuánto cuesta" inputMode="decimal" value={want.monto} aria-invalid={Boolean(wantProblem)} aria-describedby={wantProblem?wantProblemId:undefined} onChange={(event) => {setWantProblem("");setWant((w) => ({ ...w, monto: event.target.value }));}} placeholder="$ (opcional)" />
          <button type="submit" className="s-ghost" disabled={busy || !want.nombre.trim()}>Esperar 48 h</button>
          {wantProblem?<p className="s-problem" role="alert" id={wantProblemId} style={{flexBasis:"100%",minWidth:0,margin:0}}>{wantProblem}</p>:null}
        </form>
        {espera.items.length ? (
          <ul className="s-list s-espera-list">
            {espera.items.map(({ item, estado, horasFaltan }) => (
              <li key={item.id} className={`is-${estado}`}>
                <span className="s-list-main">
                  <strong>{item.nombre}</strong>
                  <small>
                    {estado === "esperando" ? `Faltan ${plural(horasFaltan, "hora", "horas")} para decidir`
                      : estado === "decide" ? "Ya pasaron 48 horas: ¿todavía lo quieres?"
                        : estado === "comprar" ? "Decidiste comprarlo: anota el importe real cuando lo pagues"
                          : `No lo compraste${item.decidido ? ` (${shortDate(item.decidido)})` : ""}`}
                  </small>
                </span>
                {item.monto != null ? <span className="s-amount-out">{money(item.monto)}</span> : null}
                <span className="s-row-actions s-espera-actions">
                  {estado === "decide" ? (
                    <>
                      <button type="button" className="s-ghost s-small" disabled={busy} onClick={() => guardar(() => decidirEspera(state, item.id, "no"))}>No lo compro</button>
                      <button type="button" className="s-ghost s-small" disabled={busy} onClick={() => guardar(() => decidirEspera(state, item.id, "comprar"))}>Lo compro</button>
                    </>
                  ) : null}
                  {estado === "comprar" ? (onQuickAdd ? (
                    <button type="button" className="s-ghost s-small s-espera-anotar" disabled={busy} aria-label={`Anotar ${item.nombre}`} onClick={() => onQuickAdd("variable", { direction: "variable", amount: "", category: null, notes: item.nombre })}>Anotar</button>
                  ) : <a className="s-ghost s-small s-espera-anotar" href={hrefOf("/hoy/anotar")}>Anotar</a>) : null}
                  {estado === "comprar" || estado === "no" ? (
                    <button type="button" className="s-link-btn s-espera-cambiar" disabled={busy} onClick={() => guardar(() => decidirEspera(state, item.id, null))}>Cambiar</button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {pasados.length ? (
        <section className="s-card s-soft" aria-labelledby="s-retos-pasados">
          <header className="s-card-head"><h2 id="s-retos-pasados">Retos anteriores</h2></header>
          <ul className="s-list">
            {pasados.map(({ reto, progreso }) => (
              <li key={reto.id}>
                <span className="s-list-main"><strong>{tituloReto(reto)}</strong><small>{detalleReto(reto, progreso)}</small></span>
                <span className={`s-pill ${ESTADO_RETO[progreso.estado]?.tone || ""}`}>{ESTADO_RETO[progreso.estado]?.label}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
