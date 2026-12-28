import { useRef, useState } from "react";
import { api } from "./api";
import { batchAccountEligible, batchIdentityIndex } from "./batch.js";
import { useDraftGuard } from "./draftGuard.js";
import { reconciliationFindings } from "./reconciliation.js";
import { makeAssignmentPreview, verifyAssignmentPreview, verifyAssignmentUndo } from "./reconciliationBatch.js";
import AssignmentReview from "./AssignmentReview.jsx";
import { money } from "./format";

const canAssign = t => t.accountId == null && batchAccountEligible(t);
const scopeKey = rows => JSON.stringify(rows.map(t=>t.id).sort((a,b)=>a-b));

/** The same preview and evidence contract used in Conciliación, restricted
 * to the user's visible selection in Mes, Semana or Día. */
export default function BatchAccount({ rows, accounts, save, embedded = false }) {
  const [id,setId] = useState("");
  const [undo,setUndo] = useState(null);
  const [busy,setBusy] = useState(false);
  const [preview,setPreview] = useState(null);
  const [selected,setSelected] = useState(new Set());
  const [acknowledged,setAcknowledged] = useState(false);
  const [feedback,setFeedback] = useState(null);
  const lock = useRef(false);
  useDraftGuard(Boolean(preview || busy));
  if (!api.batchAccount || (!rows.length && !undo && !preview && !feedback)) return null;

  const identity=batchIdentityIndex(rows);
  const safe = t=>identity.get(t.id)===t&&canAssign(t);
  const eligible = rows.filter(safe);
  const excluded = rows.filter(t=>!safe(t));
  const accountIdentity=batchIdentityIndex(accounts);
  const account = accountIdentity.get(Number(id));
  const scopeChanged = Boolean(preview && preview.scope !== scopeKey(rows));
  const selectedRows = preview?.rows.filter(t=>selected.has(t.id)) || [];
  const flagged = selectedRows.some(t=>t.duplicate);

  function cancel() {
    setPreview(null); setSelected(new Set()); setAcknowledged(false); setFeedback(null);
  }
  function toggle(rowId) {
    setSelected(old=>{const next=new Set(old);if(next.has(rowId))next.delete(rowId);else next.add(rowId);return next;});
    setAcknowledged(false); setFeedback(null);
  }
  function start() { lock.current = true; setBusy(true); setFeedback(null); }
  function finish() { lock.current = false; setBusy(false); }

  async function review() {
    if (lock.current || !account || !eligible.length) return;
    const scope = scopeKey(rows), ids = new Set(eligible.map(row=>row.id));
    start();
    try {
      const findings = reconciliationFindings(await api.state());
      const current = findings.accounts.get(account.id);
      if (!current) throw Error("La cuenta ya no existe. Elige otra.");
      const next = makeAssignmentPreview(findings,current,ids);
      if (!next.rows.length) throw Error("La selección ya no contiene movimientos elegibles.");
      setPreview({...next,scope});
      setSelected(new Set(next.rows.filter(row=>!row.duplicate).map(row=>row.id)));
      setAcknowledged(false);
    } catch (error) { setFeedback({error:true,text:error.message}); }
    finally { finish(); }
  }
  async function apply() {
    if (lock.current || !preview || scopeChanged || !selectedRows.length || (flagged && !acknowledged)) return;
    const ids = new Set(selected);
    start();
    try {
      const result = await save(async()=>api.batchAccount(verifyAssignmentPreview(await api.state(),preview,ids),preview.account.id));
      setUndo(result.inverse); cancel(); setId("");
      setFeedback({error:false,text:`Cuenta asignada a ${ids.size} movimiento${ids.size===1?"":"s"}.`});
    } catch (error) { setFeedback({error:true,text:error.message+" No se aplicó ningún movimiento."}); }
    finally { finish(); }
  }
  async function reverse() {
    if (lock.current || !undo || preview || !confirm("¿Deshacer la asignación de las " + undo.length + " filas completas?")) return;
    start();
    try {
      await save(async()=>api.batchAccount(verifyAssignmentUndo(await api.state(),undo),null));
      setUndo(null); setFeedback({error:false,text:"Asignación deshecha. Los movimientos vuelven a estar sin cuenta."});
    } catch (error) { setFeedback({error:true,text:error.message+" No se deshizo ningún movimiento."}); }
    finally { finish(); }
  }

  const panel = <section className="rev-batch" aria-label="Asignar cuenta en grupo">
    {undo && <button type="button" className="ghost" disabled={busy||Boolean(preview)} onClick={reverse}>Deshacer asignación del grupo ({undo.length})</button>}
    {(rows.length>0 || preview) && <details open={preview?true:undefined}>
      <summary>Asignar cuenta · {eligible.length} de {rows.length}</summary>
      {preview ? <AssignmentReview preview={preview} selected={selected} acknowledged={acknowledged}
        pending={busy} saving={busy} scopeChanged={scopeChanged} onToggle={toggle} onAcknowledge={setAcknowledged} onCancel={cancel} onApply={apply} /> : <>
        <p>Solo movimientos sin cuenta. Se excluyen transferencias, filas sin importe y movimientos vinculados al banco; estos últimos se corrigen individualmente.</p>
        {excluded.map(t=><p className="hint" key={t.id}>#{t.id} {t.name} · {money(t.amount,{digits:2})} · Excluido</p>)}
        <div className="rev-bulk">
          <select className="edit" aria-label="Cuenta del grupo" value={id} disabled={busy} onChange={e=>setId(e.target.value)}><option value="">Elegir cuenta para el grupo</option>{accounts.filter(a=>accountIdentity.get(a.id)===a).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button type="button" className="ghost" disabled={busy||!account||!eligible.length} onClick={review}>Revisar grupo ({eligible.length})</button>
        </div>
      </>}
    </details>}
    {feedback && <p className={feedback.error?"warn-text":"hint"} role={feedback.error?"alert":"status"}>{feedback.text}</p>}
  </section>;
  return embedded ? <div className="s-legacy s-legacy-inline">{panel}</div> : panel;
}
