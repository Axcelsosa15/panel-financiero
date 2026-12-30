import { CardDetailRows, moneyRecorded } from "./CardDetails.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { useMemo, useRef, useState } from "react";
import { api } from "../api";
import BotonAccion from "../BotonAccion.jsx";
import { useDraftGuard } from "../draftGuard.js";
import { cuenta as contar } from "../format";
import { leerCsv, leerFilas, ordenFechas, reconocer, textoDeArchivo } from "../banco/csv.js";
import { cambioDeSaldo, clasificar, claveComercio, mesDe } from "../banco/clasificar.js";
import { agregarRegla, destinosRegla, reglasGuardadas, textoSugerido } from "./reglas.js";
import "./reglas.css";
import { reglaPara } from "../../server/reglasSettings.js";
import { bankBalanceReview, bankBalanceApprovalSignature, reviewProgress, revisionIdentidad, propuestaReglaDeTanda } from "../banco/review.js";
import { hrefOf } from "./routes.js";
import { expenseCategories, money, shortDate } from "./simpleModel.js";
import "./banco.css";

const PAGINA = 40;
const COLUMNAS_KEY = "panel-financiero-banco-columnas-v1";
const CAMPOS = [["fecha", "Fecha"], ["texto", "Descripción"], ["monto", "Monto"], ["cargo", "Cargos"], ["abono", "Abonos"], ["tipo", "Cargo o abono"]];
const SIN_COLUMNAS = {};

/** Las columnas que se corrigieron la última vez con ese mismo encabezado. */
function columnasGuardadas() {
  try {
    return JSON.parse(localStorage.getItem(COLUMNAS_KEY)) || {};
  } catch {
    return {};
  }
}
function guardarColumnas(firma, ajustes) {
  try {
    const recientes = Object.entries(columnasGuardadas()).filter(([clave]) => clave !== firma).slice(-9);
    localStorage.setItem(COLUMNAS_KEY, JSON.stringify(Object.fromEntries([...recientes, [firma, ajustes]])));
  } catch {
    // Sin sitio: la próxima vez se vuelven a elegir.
  }
}

const dinero = (centavos) => `${centavos > 0 ? "+" : ""}${money(centavos / 100)}`;

const nombreMes = (mes) => new Date(`${mes}-15T12:00:00`).toLocaleDateString("es", { month: "long", year: "numeric" });

function nombreDe(txn) {
  return [txn.name || "Sin categoría", txn.notes].filter(Boolean).join(" · ");
}

/** Qué se puede hacer con una fila, según su sentido. */
function opcionesDe(state, cuentaId, sale) {
  const deudas = (state.debts?.rows || []).map((row) => ({ name: row.name, group: "deuda" }));
  const grupo = (group) => (state.categories || []).filter((row) => row.group === group).map((row) => ({ name: row.name, group }));
  const lista = sale ? [...expenseCategories(state), ...grupo("ahorro"), ...deudas] : grupo("ingreso");
  const etiqueta = { fijo: " (fijo)", ahorro: " (ahorro)", deuda: " (deuda)" };
  const vistas = new Set();
  return {
    categorias: [
      { valor: `nuevo:${sale ? "variable" : "ingreso"}:`, texto: "Sin categoría" },
      ...lista.map((row) => ({ valor: `nuevo:${row.group}:${row.name}`, texto: `${row.name}${etiqueta[row.group] || ""}` })),
    ].filter(({ valor }) => !vistas.has(valor) && vistas.add(valor)),
    cuentas: (state.accounts?.rows || []).filter((row) => row.id !== cuentaId)
      .map((row) => ({ valor: `transferencia:${row.id}`, texto: `${sale ? "Pasó a" : "Vino de"} ${row.name}` })),
  };
}

function Fila({ fila, accion, opciones, disabled, onElegir, conflicto, invalida, focusNext, onRegla }) {
  const titulo = fila.texto || "Sin descripción";
  // «Siempre así»: una regla para que la próxima vez este comercio llegue ya ordenado.
  const categoria = fila.grupo === "nuevo" && !fila.regla && /^nuevo:[^:]+:./.test(accion || "") ? accion.split(":").slice(2).join(":") : "";
  return (
    <li className="s-banco-fila">
      <span className="s-date-chip">{shortDate(fila.fecha)}</span>
      <span className="s-list-main">
        <strong>{titulo}</strong>
        <small>Línea {fila.linea} del CSV</small>
        {conflicto ? <small className="s-banco-conflicto">Este registro también está vinculado en otra fila. Cambia una elección.</small> : null}
        {invalida ? <small className="s-banco-conflicto">La elección anterior ya no está disponible. Elige de nuevo.</small> : null}
        {fila.motivo ? <small>{fila.motivo}</small> : null}
        {fila.candidatos.length === 1 ? <small>Registro existente: {nombreDe(fila.candidatos[0])} · {shortDate(fila.candidatos[0].date)}</small> : null}
        {categoria && onRegla ? (
          <button type="button" className="s-ghost s-banco-siempre" disabled={disabled} onClick={() => onRegla(fila, accion)}
            aria-label={`Siempre así: ${titulo} va a ${categoria}`}>Siempre así</button>
        ) : null}
      </span>
      <span className={fila.centavos > 0 ? "s-amount-in" : "s-amount-out"}>{dinero(fila.centavos)}</span>
      <select disabled={disabled} aria-label={`Qué hacer con ${titulo}, ${shortDate(fila.fecha)}, ${dinero(fila.centavos)}, línea ${fila.linea}`} aria-invalid={conflicto || invalida || undefined} value={accion} onChange={(event) => { onElegir(fila, event.target.value); if (event.target.value) focusNext?.(); }}>
        {fila.grupo === "revisar" || !accion ? <option value="">Elige qué hacer…</option> : null}
        {fila.candidatos.length ? (
          <optgroup label="Vincular con registro existente">
            {fila.candidatos.map((txn) => <option key={txn.id} value={`enlazar:${txn.id}`}>{`${nombreDe(txn)} · ${shortDate(txn.date)}`}</option>)}
          </optgroup>
        ) : null}
        <optgroup label="Guardar como nuevo">
          {opciones.categorias.map(({ valor, texto }) => <option key={valor} value={valor}>{texto}</option>)}
        </optgroup>
        {opciones.cuentas.length ? (
          <optgroup label="Entre mis cuentas">
            {opciones.cuentas.map(({ valor, texto }) => <option key={valor} value={valor}>{texto}</option>)}
          </optgroup>
        ) : null}
        <option value="omitir">No importar</option>
      </select>
    </li>
  );
}

function Grupo({ id, titulo, ayuda, filas, children, porResolver, disabled, footer = null }) {
  const [cuantas, setCuantas] = useState(PAGINA);
  const [soloPendientes, setSoloPendientes] = useState(false);
  const filtroRef = useRef(null);
  const pendientes = porResolver ? filas.filter(fila => porResolver.has(fila.ref)) : [];
  const visibles = soloPendientes && porResolver ? pendientes : filas;
  const count = pendientes.length;
  if (!filas.length) return null;
  return (
    <section className="s-card" aria-labelledby={`s-banco-${id}`}>
      <header className="s-card-head">
        <h2 id={`s-banco-${id}`}>{titulo}</h2>
        <span className="s-muted">{filas.length}</span>
      </header>
      <p className="s-muted">{ayuda}</p>
      {porResolver ? <div className="s-banco-revision-bar">
        <span aria-live="polite">{filas.length - count} de {filas.length} resueltos · {count} por resolver</span>
        <button ref={filtroRef} type="button" className="s-ghost" disabled={disabled} aria-pressed={soloPendientes} onClick={() => { setSoloPendientes(v => !v); setCuantas(PAGINA); }}>Solo pendientes</button>
      </div> : null}
      <ul className="s-list">{visibles.slice(0, cuantas).map(item => children(item, soloPendientes ? () => requestAnimationFrame(() => { if (document.activeElement === document.body) filtroRef.current?.focus({preventScroll:true}); }) : undefined))}</ul>
      {soloPendientes && !visibles.length ? <p className="s-muted">No quedan pendientes. Desactiva el filtro para volver a ver todas las elecciones.</p> : null}
      {visibles.length > cuantas ? (
        <button type="button" className="s-ghost" onClick={() => setCuantas((n) => n + PAGINA)}>Ver {Math.min(PAGINA, visibles.length - cuantas)} más de {visibles.length - cuantas}</button>
      ) : null}
      {footer}
    </section>
  );
}

/**
 * Presupuesto › Varios gastos › Importar del banco (ADR-005). El archivo se lee
 * aquí y no sale del aparato; hasta tocar Guardar no se escribe nada.
 */
export default function ImportarBanco({ state, save, onClose }) {
  const cuentas = (state.accounts?.rows || []).filter((row) => row.kind !== "tarjeta");
  const soloTarjetas = cuentas.length === 0 && (state.accounts?.rows || []).some((row) => row.kind === "tarjeta");
  const [cuentaElegida, setCuentaElegida] = useState(() => (cuentas.length === 1 ? cuentas[0].id : null));
  const [archivo, setArchivo] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  const [problemaArchivo, setProblemaArchivo] = useState("");
  const [ajustes, setAjustes] = useState({});
  const [desde, setDesde] = useState("");
  const [elecciones, setElecciones] = useState({});
  const [porComercio, setPorComercio] = useState({});
  const [saldo, setSaldo] = useState("");
  const [ajusteAprobado, setAjusteAprobado] = useState(null);
  const [identidadAprobada, setIdentidadAprobada] = useState(null);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");
  const [reglaPropuesta, setReglaPropuesta] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const inputRef = useRef(null);
  const lectura = useRef(0);
  const lecturaPendiente = useRef(false);
  const revisionEditada = useRef(false);
  revisionEditada.current = Boolean(archivo && (Object.keys(elecciones).length || Object.keys(porComercio).length || desde || saldo.trim() || ajusteAprobado || identidadAprobada));
  useDraftGuard(Boolean(archivo) || leyendo);

  const cuentaRow = cuentas.find((row) => row.id === cuentaElegida) || null;
  const cuentaId = cuentaRow?.id ?? null;
  const columnas = ajustes.columnas || archivo?.columnas || SIN_COLUMNAS;
  const ordenLeido = useMemo(() => (archivo && columnas.fecha != null ? ordenFechas(archivo.datos.map((fila) => fila.celdas[columnas.fecha])) : ""), [archivo, columnas.fecha]);
  const orden = ordenLeido || ajustes.orden || "";
  const faltan = archivo ? [columnas.fecha == null && "la fecha", columnas.texto == null && "la descripción", columnas.monto == null && columnas.cargo == null && columnas.abono == null && "el monto"].filter(Boolean) : [];
  const listo = Boolean(archivo) && !faltan.length && Boolean(orden);
  const leido = useMemo(() => (listo ? leerFilas(archivo.datos, { columnas, orden, alReves: Boolean(ajustes.alReves), identidad: archivo.columnas.identidad ?? -1 }) : null), [listo, archivo, columnas, orden, ajustes.alReves]);
  const opciones = useMemo(() => ({ sale: opcionesDe(state, cuentaId, true), entra: opcionesDe(state, cuentaId, false) }), [state, cuentaId]);
  const accionesPermitidas = useMemo(() => {
    const valores = lado => new Set([...lado.categorias, ...lado.cuentas].map(item => item.valor));
    return {sale: valores(opciones.sale), entra: valores(opciones.entra)};
  }, [opciones]);
  const filas = useMemo(() => {
    if (!leido || cuentaId == null) return [];
    const valores = new Set([opciones.sale, opciones.entra].flatMap((lado) => [...lado.categorias, ...lado.cuentas]).map(({ valor }) => valor));
    return clasificar({ filas: leido.filas, cuentaId, state, desde, opciones: valores });
  }, [leido, cuentaId, state, desde, opciones]);

  const accionPropuesta = (fila) => elecciones[fila.ref] ?? ((fila.grupo === "nuevo" && porComercio[claveComercio(fila)]) || fila.sugerida);
  const accionDe = (fila) => {
    const accion = accionPropuesta(fila);
    if (!accion || accion === "omitir") return accion;
    if (accion.startsWith("enlazar:")) return fila.candidatos.some(txn => txn.id === Number(accion.slice(8))) ? accion : "";
    // Una sincronización puede borrar/renombrar una categoría o cuenta
    // mientras la revisión está abierta. No guardar una elección invisible.
    const lado = fila.centavos < 0 ? accionesPermitidas.sale : accionesPermitidas.entra;
    return lado.has(accion) ? accion : "";
  };
  const elegidas = filas.map((fila) => ({ fila, accion: accionDe(fila) }));
  const guardables = elegidas.filter(({ fila, accion }) => fila.grupo !== "fuera" && accion && accion !== "omitir");
  const { pendientes, conflictos, porResolver } = reviewProgress(elegidas);
  const sinDecidir = pendientes.size;
  const hayConflictos = conflictos.size > 0;
  const de = (grupo) => filas.filter((fila) => fila.grupo === grupo);
  const identidad = revisionIdentidad(filas, cuentaId, identidadAprobada);
  const referenciaDudosa = filas.some(fila=>fila.referenciaDudosa);
  const fuera = Object.entries(de("fuera").filter(fila=>!fila.identidadSinConfirmar).reduce((n, fila) => ({ ...n, [fila.motivo]: (n[fila.motivo] || 0) + 1 }), {}));
  const mesesNuevos = [...new Set(guardables.filter(({ fila, accion }) => !accion.startsWith("enlazar:") && !mesDe(state.ledger.map((row) => row.month), fila.fecha)).map(({ fila }) => fila.fecha.slice(0, 7)))];
  const deltaImportado = cambioDeSaldo(guardables, { cuentaId, today: state.today });
  const { antes, despues, banco, diferencia, aperturaAusente, puedeAjustar, error: errorSaldo } = bankBalanceReview(
    cuentaRow, deltaImportado, saldo,
  );
  // A background sync may change the account or the selected link without an
  // event in this form. An approval belongs to this exact preview, not to a
  // boolean that remains checked when a different set of rows is saved.
  const firmaAjuste = bankBalanceApprovalSignature({ cuentaId, account:cuentaRow, today:state.today, bank:banco, delta:deltaImportado, guardables });
  const ajustar = puedeAjustar && !identidad.pendiente && !referenciaDudosa && ajusteAprobado === firmaAjuste;
  const saldoAjustado = ajustar ? banco : null;

  const soltar = () => {
    lectura.current += 1;
    lecturaPendiente.current = false;
    setLeyendo(false);
    setProblemaArchivo("");
    setArchivo(null);
    setAjustes({});
    setElecciones({});
    setPorComercio({});
    setDesde("");
    setSaldo("");
    setAjusteAprobado(null);
    setIdentidadAprobada(null);
  };
  // Vacío, el selector vuelve a avisar aunque se elija el mismo archivo.
  const vaciarSelector = () => { if (inputRef.current) inputRef.current.value = ""; };

  const abrir = async (file) => {
    if (!file || busyRef.current) return;
    // A failed replacement is not a new review. Keep the active file, choices,
    // approved balance and pagination until the replacement parses successfully.
    const turno = ++lectura.current;
    lecturaPendiente.current = true;
    setLeyendo(true);
    setProblemaArchivo("");
    try {
      const hoja = reconocer(leerCsv(textoDeArchivo(await file.arrayBuffer())));
      if (turno !== lectura.current) return;
      if (!hoja.datos.length) throw new Error("El archivo no trae movimientos.");
      if (revisionEditada.current && !window.confirm("¿Cambiar de archivo? Se descartarán las elecciones y el saldo de la revisión actual.")) {
        lecturaPendiente.current = false;
        setLeyendo(false);
        vaciarSelector();
        return;
      }
      soltar();
      setProblem("");
      setDone("");
      setReglaPropuesta(null);
      setArchivo({ nombre: file.name, turno, ...hoja });
      const antesElegidas = columnasGuardadas()[hoja.firma];
      if (antesElegidas && typeof antesElegidas === "object") setAjustes(antesElegidas);
    } catch (error) {
      if (turno !== lectura.current) return;
      lecturaPendiente.current = false;
      setLeyendo(false);
      vaciarSelector();
      setProblemaArchivo(error.message || "No se pudo leer el archivo.");
    }
  };

  const cambiarCuenta = (event) => {
    if (lecturaPendiente.current || busyRef.current) return;
    const siguiente = Number(event.target.value) || null;
    if (siguiente === cuentaId) return;
    if (revisionEditada.current && !window.confirm("¿Cambiar de cuenta? Se descartarán las elecciones y el saldo de la revisión actual.")) return;
    setCuentaElegida(siguiente);
    setElecciones({});
    setPorComercio({});
    setSaldo("");
    setAjusteAprobado(null);
    setIdentidadAprobada(null);
  };

  const ajustarLectura = (cambio) => {
    const nuevo = { ...ajustes, ...cambio };
    setAjustes(nuevo);
    guardarColumnas(archivo.firma, nuevo);
    setElecciones({});
    setPorComercio({});
    setAjusteAprobado(null);
    setIdentidadAprobada(null);
  };
  const cambiarColumna = (campo, valor) => {
    const nuevas = { ...columnas };
    if (valor === "") delete nuevas[campo];
    else nuevas[campo] = Number(valor);
    ajustarLectura({ columnas: nuevas });
  };

  const elegir = (fila, valor) => {
    setProblem("");
    setElecciones((current) => ({ ...current, [fila.ref]: valor }));
    setAjusteAprobado(null);
    // Una categoría elegida vale para los demás nuevos del mismo comercio.
    const clave = claveComercio(fila);
    if (fila.grupo === "nuevo" && clave && /^nuevo:[^:]+:./.test(valor)) setPorComercio((current) => ({ ...current, [clave]: valor }));
  };

  const crearRegla = async (fila, accion) => {
    if (busyRef.current) return;
    const [, seccion, ...resto] = accion.split(":");
    const categoria = resto.join(":");
    const resultado = agregarRegla(reglasGuardadas(state), { texto: textoSugerido(fila.texto || fila.crudo), seccion, categoria });
    if ("error" in resultado) { setProblem(resultado.error); return; }
    setProblem("");
    busyRef.current = true;
    setBusy(true);
    try {
      await save(() => api.patchSettings({ reglas: resultado.reglas }));
    } catch {
      // save() enseña el error arriba; la revisión sigue aquí.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const guardar = async () => {
    if (busyRef.current || lecturaPendiente.current) return;
    if (identidad.pendiente) { setProblem("Comprueba primero las coincidencias con identidades no confirmadas."); return; }
    if (sinDecidir) { setProblem(`${sinDecidir === 1 ? "Falta decidir 1 movimiento" : `Faltan decidir ${sinDecidir} movimientos`} en «Por revisar».`); return; }
    if (errorSaldo) { setProblem(errorSaldo); return; }
    const usados = guardables.map(({ accion }) => accion).filter((accion) => accion.startsWith("enlazar:"));
    if (new Set(usados).size !== usados.length) { setProblem("Dos filas del banco apuntan al mismo movimiento anotado. Cambia una."); return; }
    busyRef.current = true;
    setBusy(true);
    setProblem("");
    try {
      const propuesta = propuestaReglaDeTanda(elegidas, elecciones, reglasGuardadas(state));
      const { importado } = await save(() => api.importBank({
        accountId: cuentaId,
        requireCurrentCategory: true,
        rows: guardables.map(({ fila, accion }) => ({
          fecha: fila.fecha, centavos: fila.centavos, ref: fila.ref, texto: fila.texto, accion,
          antes: accion.startsWith("enlazar:") ? fila.candidatos.find((txn) => txn.id === Number(accion.slice(8)))?.bank?.ref ?? null : null,
        })),
        bankBalance: saldoAjustado == null ? null : saldoAjustado / 100,
        bankBalanceApproval: saldoAjustado == null ? null : firmaAjuste,
      }));
      soltar();
      vaciarSelector();
      setReglaPropuesta(propuesta);
      setDone(`Listo: ${[
        importado.nuevos && contar(importado.nuevos, "movimiento nuevo", "movimientos nuevos"),
        importado.enlazados && contar(importado.enlazados, "que ya tenías", "que ya tenías"),
        importado.transferencias && contar(importado.transferencias, "transferencia", "transferencias"),
      ].filter(Boolean).join(", ")}.`);
    } catch {
      // save() enseña el error arriba; la revisión sigue aquí.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const aceptarPropuesta = async () => {
    if (!reglaPropuesta || busyRef.current) return;
    const { texto, seccion, categoria } = reglaPropuesta;
    if (!destinosRegla(state).some(item => item.seccion === seccion && item.categoria === categoria)) {
      setProblem("La categoría ya no está disponible. No se creó la regla.");
      setReglaPropuesta(null);
      return;
    }
    const actuales = reglasGuardadas(state);
    if (reglaPara(texto, -1, actuales)) {
      setProblem("Ya tienes una regla que coincide. No se creó otra.");
      setReglaPropuesta(null);
      return;
    }
    const resultado = agregarRegla(actuales, { texto, seccion, categoria });
    if ("error" in resultado) { setProblem(resultado.error); setReglaPropuesta(null); return; }
    busyRef.current = true;
    setBusy(true);
    setProblem("");
    try {
      await save(() => api.patchSettings({ reglas: resultado.reglas }));
      setReglaPropuesta(null);
      setDone(previous => previous + " Regla guardada.");
    } catch {
      // Sigue visible para reintentar; no se repite la importación.
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const fila = (item, focusNext) => (
    <Fila key={item.ref} fila={item} accion={accionDe(item)} opciones={item.centavos < 0 ? opciones.sale : opciones.entra} disabled={busy} onElegir={elegir} conflicto={conflictos.has(item.ref)} invalida={Boolean(accionPropuesta(item) && !accionDe(item))} focusNext={focusNext} onRegla={crearRegla} />
  );

  return (
    <div className="s-stack s-banco">
      <section className="s-card" aria-labelledby="s-banco-titulo">
        <header className="s-card-head">
          <h2 id="s-banco-titulo">Importar del banco</h2>
          <button type="button" className="s-ghost" disabled={busy} onClick={() => { if (!archivo || window.confirm("¿Salir sin guardar lo que revisaste?")) onClose(); }}>← Varios gastos</button>
        </header>
        <p className="s-muted">Descarga los movimientos en CSV desde la página de tu banco. El archivo se lee aquí, no se sube, y nada se guarda hasta que lo apruebes.</p>
        {cuentas.length ? (
          <div className="s-plan-form">
            <label className="s-field">
              <span>Cuenta</span>
              <select disabled={busy || leyendo} value={cuentaId ?? ""} onChange={cambiarCuenta}>
                <option value="">Elige la cuenta…</option>
                {cuentas.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </label>
            <label className="s-field">
              <span>Archivo CSV</span>
              <input ref={inputRef} disabled={busy} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain,application/vnd.ms-excel" onChange={(event) => abrir(event.target.files?.[0])} />
            </label>
          </div>
        ) : (
          soloTarjetas ? (
            <p className="s-empty">El CSV se importa a una cuenta de banco o de efectivo; las tarjetas no se importan aquí. Crea una cuenta que no sea tarjeta y vuelve. <a href={hrefOf("/patrimonio")}>Ir a Cuentas →</a></p>
          ) : (
            <p className="s-empty">Primero crea la cuenta del banco. <a href={hrefOf("/patrimonio")}>Ir a Cuentas →</a></p>
          )
        )}

        {archivo ? <p className="s-muted s-banco-archivo">Revisando: {archivo.nombre}</p> : null}
        {leyendo ? <p className="s-muted" role="status">Leyendo el archivo…</p> : null}
        {problemaArchivo ? <div role="alert"><p className="s-problem">{problemaArchivo}</p>{archivo ? <p className="s-muted">La revisión anterior sigue intacta.</p> : null}</div> : null}
        {archivo ? (
          <details className="s-banco-columnas" open={faltan.length || !orden || leido?.sinSigno || undefined}>
            <summary>Columnas del archivo</summary>
            <div className="s-plan-form">
              {CAMPOS.map(([campo, etiqueta]) => (
                <label className="s-field" key={campo}>
                  <span>{etiqueta}</span>
                  <select disabled={busy} value={columnas[campo] ?? ""} onChange={(event) => cambiarColumna(campo, event.target.value)}>
                    <option value="">No está</option>
                    {archivo.nombres.map((nombre, i) => <option key={i} value={i}>{nombre}</option>)}
                  </select>
                </label>
              ))}
              {ordenLeido ? null : (
                <label className="s-field">
                  <span>Orden de la fecha</span>
                  <select disabled={busy} value={ajustes.orden || ""} onChange={(event) => ajustarLectura({ orden: event.target.value })}>
                    <option value="">Elige…</option>
                    <option value="md">Mes/día</option>
                    <option value="dm">Día/mes</option>
                  </select>
                </label>
              )}
              <label className="s-check">
                <input disabled={busy} type="checkbox" checked={Boolean(ajustes.alReves)} onChange={(event) => ajustarLectura({ alReves: event.target.checked })} />
                Los gastos vienen en positivo
              </label>
            </div>
          </details>
        ) : null}
        {faltan.length ? <p className="s-problem" role="alert">No encontré {faltan.join(" ni ")}. Elige su columna.</p> : null}
        {archivo && !faltan.length && !orden ? <p className="s-problem" role="alert">No queda claro si la fecha es mes/día o día/mes. Elige cuál es.</p> : null}
        {leido?.sinSigno && !ajustes.alReves ? <p className="s-problem" role="alert">Todo aparece como dinero que entró. Si son gastos, marca «Los gastos vienen en positivo».</p> : null}
        {listo && cuentaId == null ? <p className="s-problem" role="alert">Elige la cuenta de este archivo.</p> : null}
        {!filas.length && problem ? <p className="s-problem" role="alert">{problem}</p> : null}
        {done ? <p className="s-done" role="status">{done}</p> : null}
        {reglaPropuesta ? (
          <div className="s-stack" aria-label="Regla sugerida">
            <p className="s-muted">Guardaste {reglaPropuesta.veces} movimientos de «{reglaPropuesta.texto}» en {reglaPropuesta.categoria}. ¿Siempre así?</p>
            <div className="s-actions">
              <BotonAccion className="s-primary" ocupado={busy} onClick={aceptarPropuesta}>Crear regla</BotonAccion>
              <button type="button" className="s-ghost" disabled={busy} onClick={() => setReglaPropuesta(null)}>Ahora no</button>
            </div>
          </div>
        ) : null}
        {listo && cuentaId != null ? (
          <label className="s-field s-banco-desde">
            <span>Importar desde (opcional)</span>
            <input disabled={busy} type="date" max={state.today} value={desde} onChange={(event) => { setDesde(event.target.value); setAjusteAprobado(null); setIdentidadAprobada(null); }} />
          </label>
        ) : null}
      </section>

      <Grupo id="revisar" titulo="Por revisar" ayuda="Compara la descripción del banco con la anotada. Vincular no crea otro movimiento; guardar como nuevo sí. Elige explícitamente antes de guardar." filas={de("revisar")} porResolver={porResolver} disabled={busy} key={archivo?.turno + ":" + cuentaId}>{fila}</Grupo>
      <Grupo id="nuevo" titulo="Nuevos" ayuda="La categoría que elijas se aplica a los demás del mismo comercio." filas={de("nuevo")} porResolver={de("nuevo").some(item=>porResolver.has(item.ref)) ? porResolver : undefined} disabled={busy}>{fila}</Grupo>

      <Grupo id="identidad" titulo="Coincidencias sin identidad confirmada" ayuda="El CSV incluye identificadores de operación, pero la huella anterior sólo comparó fecha, monto y descripción. No podemos asegurar que sean el mismo cargo. Compara con el extracto original; si son distintos, descarga todos los movimientos de ese día juntos o registra el faltante tras confirmarlo. No se añadirán estas coincidencias." filas={identidad.coincidencias} disabled={busy} key={`identidad-${archivo?.turno}:${cuentaId}`} footer={(guardables.length>0 || sinDecidir>0) ? (
        <label className="s-check"><input type="checkbox" disabled={busy} checked={!identidad.pendiente} onChange={event=>{setIdentidadAprobada(event.target.checked?identidad.firma:null);setAjusteAprobado(null);setProblem("");}}/>Confirmé que las coincidencias ya están registradas</label>
      ):null}>{coincidencia=><li key={coincidencia.ref}><span className="s-list-main"><strong>{coincidencia.texto || "Sin descripción"}</strong><small>Línea {coincidencia.linea} · {shortDate(coincidencia.fecha)} · {dinero(coincidencia.centavos)}</small><small>Huella previa: {coincidencia.anterior?.name || "Sin categoría"} · {coincidencia.anterior?.date ? shortDate(coincidencia.anterior.date) : "fecha sin confirmar"}</small></span></li>}</Grupo>

      {leido && cuentaId != null && (fuera.length || leido.sinMonto || leido.malas.length) ? (
        <section className="s-card s-soft" aria-labelledby="s-banco-fuera">
          <header className="s-card-head"><h2 id="s-banco-fuera">No se importan</h2></header>
          <ul className="s-list">
            {fuera.map(([motivo, cuantos]) => <li key={motivo}><span className="s-list-main"><strong>{contar(cuantos, "movimiento", "movimientos")}</strong><small>{motivo}</small></span></li>)}
            {leido.sinMonto ? <li><span className="s-list-main"><strong>{contar(leido.sinMonto, "fila", "filas")} sin monto</strong><small>Si son movimientos de verdad, revisa «Columnas del archivo»</small></span></li> : null}
            {leido.malas.slice(0, 20).map(({ linea, motivo }) => <li key={linea}><span className="s-list-main"><strong>Línea {linea}</strong><small>{motivo}</small></span></li>)}
          </ul>
          {fuera.some(([motivo])=>motivo === "ya importado") ? <p className="s-hint">Las coincidencias usan la huella de fecha, monto y descripción. Si hay cargos iguales en extractos parciales, comprueba todos los movimientos de ese día.</p> : null}
          {leido.malas.length > 20 ? <p className="s-muted">Y {leido.malas.length - 20} líneas más que no pude leer.</p> : null}
        </section>
      ) : null}

      {leido && cuentaId != null && !leido.filas.length && !leido.malas.length && !leido.sinMonto ? <p className="s-problem" role="alert">No encontré movimientos con esas columnas.</p> : null}

      {guardables.length || sinDecidir ? (
        <section className="s-card" aria-labelledby="s-banco-saldo">
          <header className="s-card-head"><h2 id="s-banco-saldo">Saldo de {cuentaRow.name}</h2></header>
          <div className="s-stats">
            <ExpandableCard as="div" className="s-stat" label="saldo actual" summary={<><span>Ahora</span><strong>{antes == null ? "Por confirmar" : money(antes / 100)}</strong></>} details={<CardDetailRows rows={antes==null?[]:[[cuentaRow.name,moneyRecorded(antes/100)]]} note="Saldo actual registrado de la cuenta elegida; no se cambia al abrir el detalle."/>}/>
            <ExpandableCard as="div" className="s-stat" label="saldo después de importar" summary={<><span>Después de importar</span><strong>{sinDecidir || hayConflictos || referenciaDudosa || (saldoAjustado ?? despues) == null ? "Por confirmar" : money((saldoAjustado ?? despues) / 100)}</strong></>} details={<CardDetailRows rows={[[ "Movimientos elegidos",guardables.length],["Por decidir",sinDecidir],["Cambio de saldo previsto",moneyRecorded(deltaImportado/100)],...(saldoAjustado==null?[]:[["Saldo confirmado para ajuste",moneyRecorded(saldoAjustado/100)]])]} note={sinDecidir||hayConflictos||referenciaDudosa?"Saldo por confirmar; resuelve las coincidencias antes de guardar.":"Esto es una vista previa, no se ha importado ningún cargo."}/>}/>
          </div>
          <label className="s-field">
            <span>Saldo de hoy según el banco (opcional)</span>
            <input disabled={busy} inputMode="text" value={saldo} placeholder="0.00" aria-invalid={Boolean(errorSaldo) || undefined} onChange={(event) => { setSaldo(event.target.value); setAjusteAprobado(null); setProblem(""); }} />
          </label>
          {errorSaldo ? <p className="s-problem" role="alert">{errorSaldo}</p> : null}
          {antes == null ? <p className="s-muted">{aperturaAusente ? "No has confirmado el saldo inicial de esta cuenta. Los movimientos siguen siendo válidos." : "No se puede confirmar el saldo actual. Revisa la cuenta antes de ajustar su saldo inicial."}</p> : null}
          {referenciaDudosa ? <p className="s-muted" role="status">Saldo provisional: una referencia anterior no válida requiere revisión antes de ajustar el saldo inicial.</p> : identidad.pendiente ? <p className="s-muted" role="status">Saldo provisional: comprueba las coincidencias antes de guardar o ajustar el saldo inicial.</p> : sinDecidir ? (
            <p className="s-muted" role="status">{sinDecidir === 1 ? "Falta decidir 1 movimiento" : `Faltan decidir ${sinDecidir} movimientos`} en «Por revisar».</p>
          ) : hayConflictos ? (
            <p className="s-problem" role="alert">{conflictos.size} filas apuntan al mismo movimiento anotado. Corrige las elecciones antes de guardar.</p>
          ) : puedeAjustar && aperturaAusente ? (
            <label className="s-check">
              <input disabled={busy} type="checkbox" checked={ajustar} onChange={(event) => setAjusteAprobado(event.target.checked ? firmaAjuste : null)} />
              Confirmar el saldo inicial con el saldo de hoy según el banco
            </label>
          ) : puedeAjustar && diferencia != null ? (
            <>
              <p className="s-muted">Hay {money(Math.abs(diferencia) / 100)} de diferencia. Si importaste meses viejos, suele ser el saldo inicial; si no, puede faltar un movimiento.</p>
              <label className="s-check">
                <input disabled={busy} type="checkbox" checked={ajustar} onChange={(event) => setAjusteAprobado(event.target.checked ? firmaAjuste : null)} />
                Ajustar el saldo inicial para que cuadre
              </label>
            </>
          ) : banco != null && despues != null && diferencia === 0 && guardables.length ? <p className="s-done" role="status">Cuadra con el banco.</p> : null}
          {mesesNuevos.length ? <p className="s-muted">También se {mesesNuevos.length === 1 ? "crea el mes" : "crean los meses"} que {mesesNuevos.length === 1 ? "falta" : "faltan"}: {mesesNuevos.map(nombreMes).join(", ")}.</p> : null}
          {problem ? <p className="s-problem" role="alert">{problem}</p> : null}
          <div className="s-actions">
            <BotonAccion className="s-primary" ocupado={busy} disabled={leyendo || !guardables.length || identidad.pendiente || sinDecidir > 0 || hayConflictos || Boolean(errorSaldo)} onClick={guardar}>
              {`Guardar ${contar(guardables.length, "movimiento", "movimientos")}`}
            </BotonAccion>
          </div>
        </section>
      ) : null}
    </div>
  );
}
