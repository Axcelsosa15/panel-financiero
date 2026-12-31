import { useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { leerMonto } from "../../server/fieldParsers.js";
import { money } from "./simpleModel.js";
import { opcionesPayout } from "./fondeoRapido.js";

/**
 * Fondeo desde el + (lista 1, punto 26): anotar la compra de una cuenta de
 * fondeo o un payout sin ir a Fondeo. Guarda en el mismo lugar que Fondeo
 * (las evaluaciones), no como un movimiento, para no contar dos veces.
 */
export default function FondeoRapido({ state, save, amountInicial = "", onCancel, onSaved }) {
  const evaluaciones = state?.propFirms?.rows || [];
  const pendientes = opcionesPayout(evaluaciones);
  const [tipo, setTipo] = useState(pendientes.length ? "payout" : "compra");
  const [amount, setAmount] = useState(amountInicial);
  const [firma, setFirma] = useState("");
  const [etiqueta, setEtiqueta] = useState("");
  const [cual, setCual] = useState(pendientes[0]?.id ?? "");
  const [fecha, setFecha] = useState(state?.today || "");
  const [problema, setProblema] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(Boolean(String(amount).trim() || firma.trim() || etiqueta.trim()) || busy);
  const firmas = [...new Set(evaluaciones.map((row) => String(row.firmName || "").trim()).filter(Boolean))];
  const { value: monto, error: errorMonto } = leerMonto(amount);

  const submit = async (event) => {
    event.preventDefault();
    if (busyRef.current) return;
    if (errorMonto || !(monto > 0)) { setProblema(errorMonto || "Pon un monto mayor que cero."); return; }
    if (!fecha || fecha > state.today) { setProblema("Elige una fecha de hoy o de antes."); return; }
    if (tipo === "compra" && !firma.trim()) { setProblema("Escribe la prop firm."); return; }
    const elegida = pendientes.find((row) => String(row.id) === String(cual));
    if (tipo === "payout" && !elegida) { setProblema("Elige la evaluación del payout."); return; }
    busyRef.current = true;
    setBusy(true);
    setProblema("");
    try {
      if (tipo === "compra") {
        await save(() => api.createPropEval({ firmName: firma.trim(), label: etiqueta.trim() || null, cost: monto, purchaseDate: fecha, status: "activa" }));
        onSaved?.(`Guardado: compra de ${firma.trim()} · ${money(monto, { cents: !Number.isInteger(monto) })}.`);
      } else {
        await save(() => api.patchPropEval(elegida.id, { payoutAmount: monto, payoutDate: fecha, status: "pagada" }));
        onSaved?.(`Guardado: payout de ${elegida.titulo} · ${money(monto, { cents: !Number.isInteger(monto) })}.`);
      }
    } catch {
      // save() enseña el error; lo escrito se queda.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="s-quick" onSubmit={submit} aria-label="Fondeo">
      <div className="s-capture-modes" role="group" aria-label="Tipo de fondeo">
        <button type="button" className={tipo === "payout" ? "s-chip is-on" : "s-chip"} aria-pressed={tipo === "payout"} onClick={() => { setProblema(""); setTipo("payout"); }}>Payout</button>
        <button type="button" className={tipo === "compra" ? "s-chip is-on" : "s-chip"} aria-pressed={tipo === "compra"} onClick={() => { setProblema(""); setTipo("compra"); }}>Compra de cuenta</button>
      </div>
      <label className="s-field">
        <span>{tipo === "payout" ? "Monto del payout" : "Costo de la cuenta"}</span>
        <input inputMode="decimal" autoComplete="off" placeholder="0" value={amount} aria-invalid={Boolean(errorMonto)} onChange={(event) => { setProblema(""); setAmount(event.target.value); }} />
      </label>
      {tipo === "payout" ? (
        pendientes.length ? (
          <label className="s-field">
            <span>Evaluación</span>
            <select value={cual} onChange={(event) => setCual(event.target.value)}>
              {pendientes.map((row) => <option key={row.id} value={row.id}>{row.nombre}</option>)}
            </select>
          </label>
        ) : (
          <p className="s-muted">No tienes evaluaciones activas ni aprobadas. Anota primero la compra de la cuenta.</p>
        )
      ) : (
        <>
          <label className="s-field">
            <span>Prop firm</span>
            <input list="s-fondeo-firmas" placeholder="Prop firm (ej. Apex)" value={firma} onChange={(event) => { setProblema(""); setFirma(event.target.value); }} />
            <datalist id="s-fondeo-firmas">{firmas.map((name) => <option key={name} value={name} />)}</datalist>
          </label>
          <label className="s-field">
            <span>Etiqueta o tamaño <span className="s-muted">· Opcional</span></span>
            <input placeholder="50K, cuenta 2…" value={etiqueta} onChange={(event) => setEtiqueta(event.target.value)} />
          </label>
        </>
      )}
      <label className="s-field">
        <span>Fecha</span>
        <input type="date" value={fecha} max={state?.today} onChange={(event) => { setProblema(""); setFecha(event.target.value); }} />
      </label>
      {problema ? <p className="s-problem" role="alert">{problema}</p> : null}
      <p className="s-hint">{tipo === "payout" ? "Marca la evaluación como Pagada con este monto, igual que en Fondeo." : "Queda como evaluación activa en Fondeo."}</p>
      <BotonAccion type="submit" className="s-primary s-wide" ocupado={busy} disabled={!amount || (tipo === "payout" && !pendientes.length)}>
        {tipo === "payout" ? "Guardar payout" : "Guardar compra"}
      </BotonAccion>
      <button type="button" className="s-link-btn s-center" onClick={onCancel}>Volver al gasto</button>
    </form>
  );
}
