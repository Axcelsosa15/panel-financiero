import {captureTxnDeletion} from "../singleTxnDeletion.js";
import {getHouseholdGeneration} from "../clientStore.js";
import {yieldReviewedWriteTurn} from "../batchTxnEvidence.js";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import TxnAccountField from "../TxnAccountField";
import { accountBody } from "../txnCapture.js";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { api } from "../api";
import { DateEdit, Edit, TimeEdit } from "../ui";
import BotonAccion from "../BotonAccion.jsx";
import { DetailChevron } from "./PressableCard.jsx";
import { anchorRecordId, parseHashRoute } from "../hashRoute.js";
import { canonicalClassicRoute } from "../routeAliases.js";
import { renamedPath } from "./routes.js";
import { useSubmitLock } from "../useSubmitLock.js";
import { expenseCategories, money, shortDate } from "./simpleModel.js";
import { hora12 } from "../format";
import { TXN_MOODS, TXN_MOOD_LABEL } from "../../server/txnMood.js";
import { problemaMonto } from "./montoEdit.js";
import { exactTransferCents } from "../transferEvidence.js";

const pad = (value) => String(value).padStart(2, "0");

/** Primer y último día del mes del movimiento: la fecha no puede salir de su mes. */
function monthRange(month) {
  if (!month?.year || !month?.month) return {};
  const last = new Date(month.year, month.month, 0).getDate();
  return { min: `${month.year}-${pad(month.month)}-01`, max: `${month.year}-${pad(month.month)}-${pad(last)}` };
}

// Modern creation IDs survive ordinary edits. A legacy row has no stable
// creation proof, so a changed visible financial identity needs reselection.
const accountDraftIdentity = (txn) => JSON.stringify(
  typeof txn.creationId === "string" && /^[a-f0-9]{32}$/i.test(txn.creationId)
    ? [txn.id, txn.creationId.toLowerCase()]
    : [txn.id, txn.creationId ?? null, txn.monthId, txn.date, txn.section, txn.name ?? null, txn.amount ?? null, txn.notes ?? null]
);
const cents = (amount) => ({ cents: !Number.isInteger(Number(amount)) });

// Match the application's route aliases so canonicalizing an existing URL
// does not discard a draft merely because its spelling changed.
function destinationHash(hash) {
  const {path, anchor} = parseHashRoute(String(hash || "").replace(/^#/, ""));
  const canonical = canonicalClassicRoute(path);
  return `${renamedPath(canonical) || canonical}#${anchor}`;
}

/**
 * Lista de movimientos que se editan ahí mismo: toca uno y cambia concepto,
 * categoría, monto, fecha o cuenta. Los cambios se guardan al editar; confirma la cuenta con Guardar cuenta.
 */
export default function TxnEditList({ state, save, rows, month, showDate = false, label = "Movimientos", colorCategoria = null, controlRef }) {
  const [openId, setOpenId] = useState(() => anchorRecordId("mov"));
  const [accountDraft, setAccountDraft] = useState(null);
  const { busy: savingAccount, run: saveAccountOnce } = useSubmitLock();
  const acceptedHash = useRef(destinationHash(typeof window === "undefined" ? "" : window.location.hash));
  const openedAnchor = useRef(null);
  const visibleRows = useRef(rows);
  const listRef = useRef(null);
  const returnRow = useRef(null);
  const pendingDone = useRef(null);
  const liveAccountDraft = useRef(accountDraft);
  liveAccountDraft.current = accountDraft;
  const accounts = state.accounts?.rows || [];
  useDraftGuard(Boolean(accountDraft) || savingAccount);
  const allowScopeChange = () => {
    // The global draft guard handles routes/reloads, but a row/period/page
    // switch unmounts the inline fields without changing the route. Scope the
    // same evidence to this list: unrelated forms must not block it.
    if (savingAccount || listRef.current?.querySelector('[data-inline-draft="saving"]')) return false;
    const dirty = Boolean(listRef.current?.querySelector('[data-inline-draft="dirty"]'));
    if (dirty && accountDraft) return window.confirm("¿Descartar el cambio de cuenta y las ediciones sin guardar?");
    if (dirty) return window.confirm("¿Descartar las ediciones sin guardar de este movimiento?");
    return !accountDraft || window.confirm("¿Descartar el cambio de cuenta sin guardar?");
  };
  const clearScopeChange = () => { setAccountDraft(null); setOpenId(null); };
  const stopPendingDone = () => { pendingDone.current?.disconnect(); pendingDone.current=null; };
  useEffect(() => () => { pendingDone.current?.disconnect(); pendingDone.current=null; }, [openId]);
  const requestDone = id => {
    const scope=listRef.current;
    if(savingAccount)return;
    if(scope?.querySelector('[data-inline-draft="saving"]')){
      // Touching Listo blurs the field first. A reviewed write may yield a
      // browser task; honor the original close gesture after it succeeds.
      // Never close a rejected draft or an editor the user has switched away from.
      stopPendingDone();
      const observer=new MutationObserver(()=>{
        if(scope.querySelector('[data-inline-draft="saving"]'))return;
        stopPendingDone();
        if(!scope.isConnected||!scope.querySelector(`#mov-${id} .s-txn-form`)||scope.querySelector('[data-inline-draft="dirty"]'))return;
        if(liveAccountDraft.current&&!window.confirm("¿Descartar el cambio de cuenta sin guardar?"))return;
        returnRow.current=id;clearScopeChange();
      });
      pendingDone.current=observer;
      observer.observe(scope,{subtree:true,childList:true,attributes:true,attributeFilter:["data-inline-draft"]});
      return;
    }
    if(!allowScopeChange())return;
    returnRow.current=id;clearScopeChange();
  };
  useImperativeHandle(controlRef, () => ({ allowScopeChange, clearScopeChange }));
  // Listo is below a tall mobile form. When it unmounts, returning focus to
  // the same movement also returns the reader to that visible summary row.
  useLayoutEffect(() => {
    if (openId !== null || returnRow.current === null) return;
    const button = listRef.current?.querySelector(`#mov-${returnRow.current} .s-txn-row`);
    returnRow.current = null;
    if (!button) return;
    const frame = button.closest(".simple");
    const header = frame?.querySelector(".s-top")?.getBoundingClientRect();
    const dock = frame?.querySelector(".s-flows-bottom")?.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = Math.max(viewport?.offsetTop || 0, header?.bottom || 0);
    const bottom = Math.min((viewport?.offsetTop || 0) + (viewport?.height || innerHeight), dock?.height ? dock.top : innerHeight);
    const rect = button.getBoundingClientRect();
    if (rect.top < top + 4 || rect.bottom > bottom - 4) button.scrollIntoView({ block: "center", behavior: "instant" });
    button.focus({ preventScroll: true });
  }, [openId]);
  const categories = expenseCategories(state);

  const openAnchor = useCallback(currentRows => {
    const destination = acceptedHash.current;
    const id = anchorRecordId("mov", destination);
    if (openedAnchor.current === destination || id == null || !currentRows.some(txn => txn.id === id)) return;
    openedAnchor.current = destination;
    setOpenId(id);
    setAccountDraft(draft => draft?.id === id ? draft : null);
    window.requestAnimationFrame(() => {
      if (openedAnchor.current === destination) document.getElementById(`mov-${id}`)?.scrollIntoView({ block: "center" });
    });
  }, []);
  useLayoutEffect(() => {
    visibleRows.current = rows;
    openAnchor(rows);
  }, [rows, openAnchor]);
  useEffect(() => {
    // Keep one listener while App commits the new route. Replacing the
    // listener when rows change can lose the same event App is processing.
    const onHashChange = () => {
      const destination = destinationHash(window.location.hash);
      if (destination !== acceptedHash.current) {
        acceptedHash.current = destination;
        openedAnchor.current = null;
        setAccountDraft(null);
        setOpenId(null);
      }
      openAnchor(visibleRows.current);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [openAnchor]);


  return (
    <ul ref={listRef} className="s-list s-txn-list" aria-label={label}>
      {rows.map((txn) => {
        const range = monthRange((state.months?.plan || []).find((m) => m.id === txn.monthId) || month);
        const open = openId === txn.id;
        const isIn = txn.section === "ingreso";
        const amountMissing = txn.amount == null || txn.amount === "";
        const exact = exactTransferCents(txn.amount);
        const amountUnverified = !amountMissing && (exact == null || exact < 0);
        const amountLabel = amountMissing ? "Sin monto" : amountUnverified ? "Revisar monto" : money(txn.amount, cents(txn.amount));
        const signedAmount = amountMissing || amountUnverified || exact === 0 ? amountLabel : `${isIn ? "+" : "−"}${amountLabel}`;
        const title = txn.notes || txn.name || (isIn ? "Ingreso" : "Gasto");
        const options = categories.filter((option) => option.group === txn.section);
        const pickable = txn.section === "variable" || txn.section === "fijo";
        const inList = !txn.name || options.some((option) => option.name === txn.name);
        const getDraftIdentity = () => JSON.stringify([getHouseholdGeneration(),accountDraftIdentity(txn)]);
        const patch = (body, proof=captureTxnDeletion(state,txn)) => save(async () => api.patchTxn(txn.id, body, await proof()),{refreshOnRejected:true});
        // Changing a category here must use the same double-count guard as
        // entering a payment or renaming it in Mes. A declined confirmation
        // is not a failed or successful save; the edit restores its value.
        const rename = async (value) => {
          const next = value || null;
          if (next === (txn.name || null)) return true;
          const proof=captureTxnDeletion(state,txn);
          if (!(await confirmLedgerName({
            next, section: txn.section, accountId: txn.accountId, accounts,
            txns: (state.ledger || []).flatMap((m) => m.transactions || []),
            manualPayments: state.manualPayments,
          }))) return false;
          await patch({ name: next },proof);
          return true;
        };
        const account = accounts.find((a) => a.id === txn.accountId);
        // La emoción es de gastos variables, igual que en Anotar. Una que ya
        // esté guardada en otro tipo se sigue viendo, pero ahí no se pregunta.
        const conAnimo = txn.section === "variable" && txn.transferGroupId == null;
        // Sin concepto el título ya es la categoría: repetirla en la línea
        // de abajo («Alimentos / Alimentos · Sin cuenta») no aporta nada.
        const detalle = [
          txn.notes ? txn.name || "Sin categoría" : txn.name ? null : "Sin categoría",
          account?.name || "Sin cuenta",
          txn.time ? hora12(txn.time) : null,
          isIn ? "ingreso" : null,
          txn.mood ? TXN_MOOD_LABEL[txn.mood] : null,
        ].filter(Boolean).join(" · ");
        // A draft belongs to a record, never to whichever row is currently
        // open. Even a scope change from elsewhere cannot copy its selection.
        const draft = accountDraft?.id === txn.id ? accountDraft : null;
        const originalAccount = String(txn.accountId ?? "");
        const choice = draft?.choice || { accountId: originalAccount, newAccount: null };
        const commitAccount = async () => {
          if (!draft || savingAccount) return;
          await saveAccountOnce(async () => {
            try {
              if (!(await confirmLedgerName({ next: txn.name, section: txn.section, accountId: choice.accountId, accounts, txns: (state.ledger || []).flatMap((m) => m.transactions || []), manualPayments: state.manualPayments }))) return;
              await save(async () => {
                await yieldReviewedWriteTurn();
                if (getHouseholdGeneration() !== draft.generation) throw Error("El hogar cambió. Revisa el movimiento antes de guardar.");
                const current = await api.state();
                const fresh = current.ledger.flatMap(m => m.transactions || []).find(row => row.id === draft.id);
                if (!fresh || accountDraftIdentity(fresh) !== draft.identity) throw Error("El movimiento cambió. Revisa la selección antes de guardar.");
                if (String(fresh.accountId ?? "") !== draft.before) throw Error("La cuenta del movimiento cambió. Revisa la selección antes de guardar.");
                const proof = captureTxnDeletion(current, fresh);
                const expected = await proof();
                if (getHouseholdGeneration() !== draft.generation) throw Error("El hogar cambió. Revisa el movimiento antes de guardar.");
                return api.patchTxn(draft.id, accountBody(choice), expected);
              }, {refreshOnRejected:true});
              setAccountDraft(current => current?.id === draft.id ? null : current);
            } catch { /* save() ya enseña el error arriba y conserva el borrador. */ }
          });
        };
        return (
          <li key={txn.id} id={`mov-${txn.id}`} className={`s-txn${open ? " is-open" : ""}`}>
            <button
              type="button"
              className="s-txn-row"
              aria-expanded={open}
              aria-label={`${open ? "Cerrar" : "Editar"} ${title}, ${amountLabel}`}
              onClick={() => { if (!allowScopeChange()) return; setAccountDraft(null); setOpenId(open ? null : txn.id); }}
            >
              {showDate ? <span className="s-date-chip">{shortDate(txn.date)}</span> : null}
              {colorCategoria && txn.name ? (
                <span className="s-cat-dot" style={{ background: colorCategoria(txn.name) }} aria-hidden="true" />
              ) : null}
              <span className="s-list-main">
                <strong>{title}</strong>
                <small>{detalle}</small>
              </span>
              <span className="s-txn-value">
                <span className={amountMissing || amountUnverified ? "s-amount-unknown s-muted" : isIn ? "s-amount-in" : "s-amount-out"}>
                  {signedAmount}
                </span>
                <DetailChevron />
              </span>
            </button>
            {open ? (
              <div className="s-txn-form">
                <label className="is-wide">
                  <span>Concepto</span>
                  <Edit label="Concepto" getDraftIdentity={getDraftIdentity} placeholder="Súper, gasolina…" value={txn.notes} onSave={(value) => patch({ notes: value })} />
                </label>
                <label>
                  <span>Monto</span>
                  <Edit kind="number" label="Monto" getDraftIdentity={getDraftIdentity} placeholder="0.00" value={txn.amount} preserveRawNumber={amountUnverified} validate={(next) => problemaMonto(next, txn.amount)} onSave={(value) => patch({ amount: value })} />
                </label>
                <label>
                  <span>Fecha</span>
                  <DateEdit className="" label="Fecha" getDraftIdentity={getDraftIdentity} min={range.min} max={range.max} value={txn.date} onSave={(value) => patch({ date: value })} />
                </label>
                <label><span>Hora</span><TimeEdit className="" label="Hora" getDraftIdentity={getDraftIdentity} value={txn.time || ""} onSave={(value) => patch({ time: value || null })} /></label>
                <label>
                  <span>Categoría</span>
                  {pickable ? (
                    <select aria-label="Categoría" value={txn.name || ""} onChange={async event => {
                      const node = event.currentTarget;
                      try { if(!(await rename(node.value))) node.value=txn.name||""; }
                      catch { node.value=txn.name||""; /* App displays failed save. */ }
                    }}>
                      <option value="">Sin categoría</option>
                      {inList ? null : <option value={txn.name}>{txn.name}</option>}
                      {options.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}
                    </select>
                  ) : (
                    <Edit label="Categoría" getDraftIdentity={getDraftIdentity} placeholder="Nombre" value={txn.name} onSave={rename} />
                  )}
                </label>
                {conAnimo ? (
                  <div className="is-wide s-mood">
                    <span id={`s-txn-mood-${txn.id}`}>¿Cómo te sentías? <span className="s-muted">· Opcional</span></span>
                    <div className="s-chips" role="group" aria-labelledby={`s-txn-mood-${txn.id}`}>
                      {TXN_MOODS.map((id) => (
                        <button
                          type="button"
                          key={id}
                          className={txn.mood === id ? "s-chip is-on" : "s-chip"}
                          aria-pressed={txn.mood === id}
                          onClick={() => patch({ mood: txn.mood === id ? null : id }).catch(() => {})}
                        >
                          {TXN_MOOD_LABEL[id]}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="is-wide">
                  <TxnAccountField accounts={accounts} value={choice} onChange={value => setAccountDraft(!value.newAccount && String(value.accountId ?? "") === originalAccount ? null : { id: txn.id, before: originalAccount, identity: accountDraftIdentity(txn), generation: getHouseholdGeneration(), choice: value })} disabled={savingAccount} />
                  {draft ? <BotonAccion className="s-primary s-small" ocupado={savingAccount} disabled={Boolean(choice.newAccount && !choice.newAccount.name.trim())} onClick={commitAccount}>Guardar cuenta</BotonAccion> : null}
                </div>
                <label className="is-wide"><span>Método</span><Edit label="Método de pago" getDraftIdentity={getDraftIdentity} value={txn.method} placeholder="ACH, débito…" onSave={(value) => patch({ method: value })} /></label>
                <div className="s-txn-actions">
                  <button type="button" className="s-ghost" onClick={() => requestDone(txn.id)}>Listo</button>
                  <button
                    type="button"
                    className="s-ghost is-danger"
                    disabled={savingAccount}
                    onClick={() => { const proof=captureTxnDeletion(state,txn); if (!window.confirm(`¿Quitar «${title}» (${amountLabel})?`)) return; clearScopeChange(); save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true}).catch(() => {}); }}
                  >
                    Quitar
                  </button>
                </div>
                <p className="s-hint is-wide">Cada cambio se guarda al salir del campo; la emoción, al tocarla. Si quitas uno por error, toca Deshacer.</p>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
