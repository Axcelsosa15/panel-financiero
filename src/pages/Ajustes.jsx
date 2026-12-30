import { CardDetailRows } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {immersiveHref} from "../master/immersiveRoutes.js";
import {WorkflowBar,MasterPickers,useMaster} from "../master/Master.jsx";
import Views from "../Views";
import CycleLog from "../CycleLog";
import UpdateCheck from "../UpdateCheck";
import ResetHousehold from "./ResetHousehold";
import TusDatos from "../TusDatos";
import { useMemo, useState } from "react";
import "./ajustes.css";
import { buildAllDataLinkGroups } from "../dataLinks";
import VidrioAjuste from "../simple/VidrioAjuste.jsx";
import { useNoticeCenter } from "../noticeCenter.js";
import { isClientStore } from "../api.js";
import HorarioCierre from "./HorarioCierre.jsx";
import {
  COLOR_PALETTES,
  DEFAULT_PALETTE_ID,
  PATRIMONIAL_PALETTE_ID,
  PATRIMONIAL_PALETTE,
  KEY_TOKEN_FIELDS,
  KEY_TOKEN_LABELS,
  getPaletteById,
  paletteContrastIssues,
  pickKeyTokens,
  resolvePaletteTokens,
} from "../colorPalettes";
import {
  customizedFields,
  filterLinkGroups,
  layoutIsDefault,
  parseHexDraft,
} from "../ajustesStats";

// Estado transitorio por entrada del historial: una visita nueva empieza
// plegada, pero Atrás tras abrir un atajo recupera el bloque donde se quedó.
// No se graba una preferencia en el hogar ni en el perfil del usuario.
const conexionesAbiertas = new Set();
function conexionesEntry() {
  if (typeof window === "undefined") return null;
  const native = window.navigation?.currentEntry?.key;
  if (native) return `native:${native}`;
  const marker = window.history.state?.panelFinancieroScrollEntry;
  return marker?.hash === window.location.hash && typeof marker.id === "string"
    ? `history:${marker.scrollId ?? marker.id}` : null;
}

/**
 * Ajustes — Conexiones + Apariencia / Colores.
 *
 * `inFrame` = esta página está envuelta en una pestaña del modo simple. Ahí no
 * hay menú lateral, ni rejilla del workspace, ni la paleta del panel completo:
 * `.simple` codifica sus propios colores en `simple.css`. Tres bloques de esta
 * página solo mueven ese alrededor, así que dentro del marco no cambiaban nada
 * de lo que la persona tenía delante:
 *
 *   - Vistas guardadas (paneles, columnas, colores, densidad)
 *   - Distribución del espacio (ancho del workspace y del menú)
 *   - Apariencia / Colores — cuyo propio texto promete «se aplica a todo el panel»
 *
 * No se borran ni se esconden: se sustituyen por una línea que dice dónde viven
 * y un enlace que lleva ahí. Esconderlos dejaría a la persona sin saber adónde
 * fueron, que es el mismo problema con otra cara.
 */
export default function Ajustes({ state, save, uiPrefs, onUiPrefsChange, inFrame = false }) {
  const {powerhouse}=useMaster();
  const { hiddenCount = 0 } = useNoticeCenter();
  const defaultPaletteId=powerhouse?PATRIMONIAL_PALETTE_ID:DEFAULT_PALETTE_ID;
  const paletteOptions=powerhouse?[PATRIMONIAL_PALETTE,...COLOR_PALETTES]:COLOR_PALETTES;
  const groups = buildAllDataLinkGroups(state);
  const jumpCount = groups.reduce((sum, group) => sum + group.links.length, 0);
  const [linkQuery, setLinkQuery] = useState("");
  const [conexionesOpen, setConexionesOpen] = useState(() => conexionesAbiertas.has(conexionesEntry()));
  function toggleConexiones() {
    const next = !conexionesOpen;
    const entry = conexionesEntry();
    if (entry) {
      if (next) {
        conexionesAbiertas.add(entry);
        // Acotado como el resto del rastro de navegación.
        if (conexionesAbiertas.size > 60) conexionesAbiertas.delete(conexionesAbiertas.values().next().value);
      } else conexionesAbiertas.delete(entry);
    }
    setConexionesOpen(next);
  }
  const shown = useMemo(() => filterLinkGroups(groups, linkQuery), [groups, linkQuery]);
  // Lo que la persona va escribiendo en cada casilla de color. Antes la casilla
  // estaba atada al color guardado y cada tecla que no formaba un color completo
  // se borraba: solo se podía pegar, nunca escribir.
  const [hexDrafts, setHexDrafts] = useState({});

  // App owns hash-anchor scrolling in both layouts. The local section
  // index does not change routes; its destination should receive focus so
  // keyboard and screen-reader navigation continue where the reader arrives.
  function jumpToSection(id) {
    const section = document.getElementById(id);
    if (!section) return;
    const heading = section.matches("h2,h3") ? section : section.querySelector("h2,h3") || section;
    if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start", behavior: "instant" });
  }

  const paletteId = uiPrefs?.paletteId || defaultPaletteId;
  const paletteTokens = uiPrefs?.paletteTokens || null;
  const resolved = useMemo(
    () => resolvePaletteTokens({ paletteId, paletteTokens }),
    [paletteId, paletteTokens],
  );
  const keyTokens = useMemo(
    () => pickKeyTokens(resolved.tokens),
    [resolved.tokens],
  );

  const contrastIssues = useMemo(() => paletteContrastIssues(resolved.tokens), [resolved.tokens]);
  const canEditPalette = typeof onUiPrefsChange === "function";
  const basePalette = getPaletteById(resolved.paletteId);
  const changedFields = useMemo(
    () => customizedFields(basePalette.tokens, paletteTokens, KEY_TOKEN_FIELDS),
    [basePalette, paletteTokens],
  );
  const colorsAreDefault = resolved.paletteId === defaultPaletteId && !resolved.isCustomized;
  const layoutDefault = layoutIsDefault(uiPrefs);

  function selectPalette(id) {
    if (!canEditPalette) return;
    onUiPrefsChange({ ...(uiPrefs || {}), paletteId: id, paletteTokens: null });
  }

  function tweakToken(field, value) {
    if (!canEditPalette) return;
    const next = { ...(paletteTokens || {}) };
    const normalized = value.toUpperCase();
    if (normalized === getPaletteById(paletteId).tokens[field]) delete next[field];
    else next[field] = normalized;
    onUiPrefsChange({
      ...(uiPrefs || {}),
      paletteId,
      paletteTokens: Object.keys(next).length ? next : null,
    });
  }

  function resetToken(field) {
    if (!canEditPalette) return;
    setHexDrafts((drafts) => ({ ...drafts, [field]: undefined }));
    tweakToken(field, basePalette.tokens[field]);
  }

  function backToPalette() {
    if (!canEditPalette) return;
    setHexDrafts({});
    onUiPrefsChange({ ...(uiPrefs || {}), paletteId: resolved.paletteId, paletteTokens: null });
  }

  function resetColors() {
    if (!canEditPalette) return;
    // Es la única acción de Ajustes que descarta trabajo sin preguntar: los
    // colores escritos a mano no vuelven (tras el reseteo ya no hay estado
    // «personalizado» del que deshacer). Se confirma diciendo cuántos son.
    const pierde = resolved.isCustomized
      ? ` Se perderán los ${changedFields.length === 1 ? "1 color cambiado" : `${changedFields.length} colores cambiados`} a mano.`
      : "";
    if (!window.confirm(`¿Restablecer los colores a la paleta por defecto?${pierde}`)) return;
    setHexDrafts({});
    onUiPrefsChange({
      ...(uiPrefs || {}),
      paletteId: defaultPaletteId,
      paletteTokens: null,
    });
  }

  return (
    <main className="tower ajustes-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas</p>
          <h1>Ajustes</h1>
        </div>
        {/* Dentro del marco la apariencia ya no se toca aquí: el pie de la
            cabecera no puede seguir prometiéndola. */}
        <p className="sub tower-brief">Preferencias, datos y mantenimiento del panel</p>
      </header>
      <WorkflowBar />
      <nav className="ajustes-index" aria-label="Secciones de Ajustes">
        {[["ajustes-datos", "Datos y respaldo"], ...(isClientStore ? [["ajustes-cierre", "Horario de cierre"]] : []), ["ajustes-apariencia", "Apariencia"], ["conexiones", "Conexiones"], ["zona-de-riesgo", "Zona de riesgo"]].map(([id, label]) => (
          <button key={id} type="button" className="ghost" onClick={() => jumpToSection(id)}>{label}</button>
        ))}
        <a className="button ghost ajustes-notice-entry" href={inFrame ? "#/herramientas/avisos" : "#/avisos"} aria-label={`Avisos internos, ${hiddenCount} ${hiddenCount === 1 ? "aviso oculto o reducido temporalmente" : "avisos ocultos o reducidos temporalmente"}`}>
          <span>Avisos internos</span><span className="ajustes-notice-count">{hiddenCount} {hiddenCount === 1 ? "temporal" : "temporales"}</span>
        </a>
      </nav>
      <section id="ajustes-datos" className="panel ajustes-data" aria-labelledby="ajustes-datos-heading">
        <h2 id="ajustes-datos-heading">Datos y respaldo</h2>
        <p className="hint">Gestiona tu cuenta, conserva una copia y consulta el historial de cambios.</p>
        <div className="ajustes-data-actions">
          <a className="button ghost s-link" href={powerhouse?immersiveHref("#/mas"):"#/mas"}>Sincronizar móvil y computadora →</a>
        </div>
        {/* Descargar, respaldos e importar: la misma pieza que Guía. Empezar
            de cero no va aquí: vive abajo, en la Zona de riesgo. */}
        <TusDatos state={state} save={save}/>
        <CycleLog state={state} save={save}/>
      </section>
      {isClientStore ? <HorarioCierre state={state} save={save}/> : null}
      <UpdateCheck/>
      <div id="ajustes-apariencia" className="ajustes-section-title">
        <h2>Apariencia y vistas</h2>
        <p className="hint">El panel usa un solo aspecto: el del diseño nuevo. Los demás quedan aquí, en Clásico, por si quieres probarlos; no cambian tus finanzas.</p>
      </div>
      {inFrame ? null : <><MasterPickers/><VidrioAjuste clasico/><Views/></>}


      {inFrame ? (
        <section className="panel ajustes-fuera-del-marco" aria-labelledby="ajustes-fuera-heading">
          <h2 id="ajustes-fuera-heading">Apariencia y distribución: en el panel completo</h2>
          <p className="hint">
            Las paletas de color, el ancho del menú y las vistas guardadas son del panel completo:
            cambian su menú lateral y su rejilla, que aquí no están. Este diseño lleva sus propios
            colores, así que tocarlos desde aquí no cambiaría nada de lo que ves.
          </p>
          <p>
            <a className="button ghost" href="#/ajustes" data-salir-del-marco="">
              Abrir Ajustes en el panel completo →
            </a>
          </p>
        </section>
      ) : (
      <>
      <section className="workspace-settings panel" aria-labelledby="workspace-settings-heading">
        <h2 id="workspace-settings-heading">Distribución del espacio</h2>
        <div className="workspace-setting-row">
          <label htmlFor="workspace-width">Ancho del área de trabajo</label>
          <select id="workspace-width" value={uiPrefs?.workspaceWidth || "fluid"} disabled={!canEditPalette}
            onChange={event => onUiPrefsChange({ ...uiPrefs, workspaceWidth: event.target.value })}>
            <option value="fluid">Ancho adaptable</option>
            <option value="focused">Vista centrada</option>
          </select>
        </div>
        <div className="workspace-setting-row">
          <label htmlFor="workspace-nav-width">Ancho del menú (escritorio): {uiPrefs?.navWidth || 232}px</label>
          <input id="workspace-nav-width" type="range" min="200" max="320" step="4" value={uiPrefs?.navWidth || 232} disabled={!canEditPalette}
            onChange={event => onUiPrefsChange({ ...uiPrefs, navWidth: Number(event.target.value) })} />
        </div>
        <button type="button" className="ghost" disabled={!canEditPalette || layoutDefault} onClick={() => onUiPrefsChange({ ...uiPrefs, workspaceWidth: "fluid", navWidth: 232 })}>Restaurar distribución</button>
        <p className="hint ajustes-layout-note">
          {layoutDefault ? "Está como viene de fábrica: ancho adaptable y menú de 232px." : "La cambiaste. «Restaurar distribución» la deja como venía."}
        </p>
      </section>

      <section className="apariencia-block" aria-labelledby="apariencia-heading">
        <header className="apariencia-head">
          <div>
            <h2 id="apariencia-heading">Apariencia / Colores</h2>
            <p className="hint">
              Elige una paleta o ajusta cada color. Cambia este diseño y se queda solo en este navegador:
              en el móvil lo eliges aparte.
            </p>
          </div>
          {canEditPalette ? (
            <button type="button" className="ghost apariencia-reset" onClick={resetColors} disabled={colorsAreDefault}>
              Restablecer colores
            </button>
          ) : null}
        </header>

        <div className="palette-grid" role="list" aria-label="Paletas predefinidas">
          {paletteOptions.map((palette) => {
            const active = resolved.paletteId === palette.id && !resolved.isCustomized;
            const swatch = palette.tokens;
            return (
              <div key={palette.id} role="listitem">
                <button
                  type="button"
                  className={`palette-swatch${active ? " is-active" : ""}`}
                  aria-pressed={active}
                  disabled={!canEditPalette}
                  onClick={() => selectPalette(palette.id)}
                >
                  <span className="palette-swatch-bar" aria-hidden="true">
                    <span style={{ background: swatch.primary }} />
                    <span style={{ background: swatch.background }} />
                    <span style={{ background: swatch.surface }} />
                    <span style={{ background: swatch.textPrimary }} />
                    <span style={{ background: swatch.positive }} />
                    <span style={{ background: swatch.warning }} />
                    <span style={{ background: swatch.negative }} />
                  </span>
                  <span className="palette-swatch-meta">
                    <span className="palette-swatch-name">{palette.name}</span>
                    <span className="palette-swatch-blurb">{palette.blurb}</span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {resolved.isCustomized ? (
          <div className="hint apariencia-custom-note" role="status">
            <span>
              Cambiaste {changedFields.length === 1 ? "1 color" : `${changedFields.length} colores`} de la paleta
              «{basePalette.name}»: {changedFields.map((field) => KEY_TOKEN_LABELS[field]).join(", ")}.
            </span>
            {canEditPalette ? (
              <button type="button" className="ghost" onClick={backToPalette}>
                Volver a «{basePalette.name}» sin cambios
              </button>
            ) : null}
          </div>
        ) : null}

        {!!contrastIssues.length && (
          <div className="palette-contrast-warning" role="status">
            <strong>Contraste insuficiente</strong>
            <p>Algunos textos se van a leer mal: estos pares de colores no llegan al mínimo de 4.5:1 para texto normal. Cambia uno de los dos o vuelve a la paleta.</p>
            <ul>{contrastIssues.map(issue => <li key={issue.label}>{issue.label}: {issue.ratio.toFixed(2)}:1</li>)}</ul>
          </div>
        )}
        <div className="token-tweak" role="group" aria-label="Ajustar colores clave">
          {KEY_TOKEN_FIELDS.map((field) => {
            const label = KEY_TOKEN_LABELS[field];
            const changed = changedFields.includes(field);
            const draft = hexDrafts[field];
            const draftBad = draft !== undefined && parseHexDraft(draft) === null;
            const hexId = `token-hex-${field}`;
            return (
              <div key={field} className={`token-tweak-row${changed ? " is-changed" : ""}`}>
                <label className="token-tweak-label" htmlFor={hexId}>
                  {label}
                  {changed ? <span className="token-tweak-flag">cambiado</span> : null}
                </label>
                <span className="token-tweak-controls">
                  <input
                    type="color"
                    value={normalizeColorInput(keyTokens[field])}
                    disabled={!canEditPalette}
                    aria-label={`${label} color`}
                    onChange={(event) => {
                      setHexDrafts((drafts) => ({ ...drafts, [field]: undefined }));
                      tweakToken(field, event.target.value);
                    }}
                  />
                  <input
                    id={hexId}
                    type="text"
                    className={`token-tweak-hex${draftBad ? " is-bad" : ""}`}
                    spellCheck={false}
                    autoComplete="off"
                    maxLength={7}
                    value={draft ?? keyTokens[field] ?? ""}
                    disabled={!canEditPalette}
                    aria-label={`${label} hex`}
                    aria-invalid={draftBad || undefined}
                    title="Escribe el código, por ejemplo #1F6F78 o #1af"
                    onChange={(event) => {
                      const value = event.target.value;
                      setHexDrafts((drafts) => ({ ...drafts, [field]: value }));
                      const parsed = parseHexDraft(value);
                      if (parsed && value.replace(/^#/, "").length === 6) tweakToken(field, parsed);
                    }}
                    onBlur={() => {
                      const parsed = parseHexDraft(draft);
                      if (parsed) tweakToken(field, parsed);
                      setHexDrafts((drafts) => ({ ...drafts, [field]: undefined }));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                      if (event.key === "Escape") setHexDrafts((drafts) => ({ ...drafts, [field]: undefined }));
                    }}
                  />
                  {changed && canEditPalette ? (
                    <button
                      type="button"
                      className="ghost token-tweak-undo"
                      aria-label={`${label}: volver al color de la paleta`}
                      title={`Volver a ${basePalette.tokens[field]}`}
                      onClick={() => resetToken(field)}
                    >
                      Quitar
                    </button>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
        <p className="hint token-tweak-help">
          Puedes escribir el código con o sin «#», y también la forma corta de 3 cifras. Si no es un color
          completo, al salir de la casilla vuelve al color que había.
        </p>
      </section>
      </>
      )}

      <section className="ajustes-conexiones" aria-labelledby="conexiones">
      <h2 id="conexiones">
        <button type="button" className="conexiones-toggle" aria-expanded={conexionesOpen} aria-controls="conexiones-contenido" onClick={toggleConexiones}>
          <span>Conexiones</span>
          <svg aria-hidden="true" focusable="false" className="conexiones-chevron" viewBox="0 0 24 24" width="20" height="20">
            <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </button>
      </h2>
      <div id="conexiones-contenido" hidden={!conexionesOpen}>
      <section className="ops-strip ops-strip-compact" aria-label="Estado de conexiones">
        <ExpandableCard as="article" className="ops-cell" label="páginas conectadas" summary={<>
          <div className="ops-label">Páginas conectadas</div>
          <div className="ops-value">{groups.length}</div>
          <div className="ops-meta">Tienen atajos a otras páginas</div>
        </>} details={<CardDetailRows rows={groups.map(group=>[group.title,group.links.length])} note="Páginas con conexiones disponibles."/>}/>
        <ExpandableCard as="article" className="ops-cell" label="atajos" summary={<>
          <div className="ops-label">Atajos</div>
          <div className="ops-value">{jumpCount}</div>
          <div className="ops-meta">En la lista de abajo</div>
        </>} details={<CardDetailRows rows={groups.flatMap(group=>group.links.map(link=>[group.title,<a href={link.href}>{link.label}</a>]))} note="Atajos disponibles entre páginas."/>}/>
        <ExpandableCard as="article" className="ops-cell" label="mes activo" summary={<>
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">Los atajos de semana abren este mes</div>
        </>} details={<CardDetailRows rows={state.activeMonth?[[state.activeMonth.label,state.activeMonth.kind==="plan"?"Plan":"Historial"]]:[]} href="#/mes"/>}/>
        {inFrame ? null : (
          <ExpandableCard as="article" className="ops-cell" label="colores" summary={<>
            <div className="ops-label">Colores</div>
            <div className="ops-value ops-value-sm">{basePalette.name}</div>
            <div className="ops-meta">
              {changedFields.length
                ? `${changedFields.length === 1 ? "1 color cambiado" : `${changedFields.length} colores cambiados`} a mano`
                : "Tal como viene la paleta"}
              {contrastIssues.length ? ` · ${contrastIssues.length === 1 ? "1 par se lee mal" : `${contrastIssues.length} pares se leen mal`}` : ""}
            </div>
          </>} details={<CardDetailRows rows={[...changedFields.map(field=>[KEY_TOKEN_LABELS[field],"Personalizado"]),...contrastIssues.map(issue=>[issue.label,`${issue.ratio.toFixed(2)}:1`])]} empty="Paleta original, sin cambios ni alertas de contraste."/>}/>
        )}
      </section>

      <p className="hint">
        Todos los atajos entre páginas. El panel lateral muestra solo los de la página donde estás;
        aquí está la lista completa. También puedes buscarlos con ⌘/Ctrl+K.
      </p>
      <div className="conexiones-search">
        <label htmlFor="conexiones-q">Buscar atajo</label>
        <input
          id="conexiones-q"
          type="search"
          className="edit"
          placeholder="Página o atajo, por ejemplo «pagos»"
          value={linkQuery}
          onChange={(event) => setLinkQuery(event.target.value)}
        />
        {linkQuery ? (
          <>
            <span className="hint" role="status">
              {shown.linkCount === 1 ? "1 atajo" : `${shown.linkCount} atajos`} de {jumpCount}
            </span>
            <button type="button" className="ghost" onClick={() => setLinkQuery("")}>Ver todos</button>
          </>
        ) : null}
      </div>

      {linkQuery && !shown.groups.length ? (
        <p className="hint conexiones-empty">
          Ningún atajo dice «{linkQuery.trim()}». Prueba con el nombre de la página, como «Mes» o «Pasivos».
        </p>
      ) : null}

      <div className="conexiones-board" role="list">
        {shown.groups.map((group) => (
          <section className="conexiones-group" key={group.id} role="listitem">
            <header className="conexiones-group-head">
              <h3>{group.title}</h3>
              <a className="conexiones-open" href={`#${group.route.split("#")[0]}`} aria-label={`Abrir ${group.title}`}>
                Abrir
              </a>
            </header>
            <nav className="data-links" aria-label={`Conexiones de ${group.title}`}>
              <div className="data-links-row">
                {group.links.map((link) => (
                  <a
                    key={link.id}
                    className="data-link"
                    href={link.href}
                    title={link.hint || link.label}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </nav>
          </section>
        ))}
      </div>
      </div>
      </section>
      <ResetHousehold save={save}/>
    </main>
  );
}

function normalizeColorInput(hex) {
  if (typeof hex === "string" && /^#[0-9a-fA-F]{6}$/i.test(hex)) return hex.toLowerCase();
  return "#000000";
}


