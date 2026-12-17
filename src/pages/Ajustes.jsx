import Views from "../Views";
import CycleLog from "../CycleLog";
import { useMemo } from "react";
import { buildAllDataLinkGroups } from "../dataLinks";
import {
  COLOR_PALETTES,
  DEFAULT_PALETTE_ID,
  KEY_TOKEN_FIELDS,
  KEY_TOKEN_LABELS,
  getPaletteById,
  paletteContrastIssues,
  pickKeyTokens,
  resolvePaletteTokens,
} from "../colorPalettes";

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
  const groups = buildAllDataLinkGroups(state);
  const jumpCount = groups.reduce((sum, group) => sum + group.links.length, 0);

  const paletteId = uiPrefs?.paletteId || DEFAULT_PALETTE_ID;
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

  function resetColors() {
    if (!canEditPalette) return;
    onUiPrefsChange({
      ...(uiPrefs || {}),
      paletteId: DEFAULT_PALETTE_ID,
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
        <p className="sub tower-brief">{inFrame ? "Catálogo de Conexiones" : "Apariencia, vistas guardadas y atajos entre páginas"}</p>
      </header>
      <p className="sub">
        <a href="#/mas">Sincronizar móvil y computadora →</a>
      </p>
      {inFrame ? null : <Views/>}
      <CycleLog state={state} save={save}/>

      <section className="ops-strip ops-strip-compact" aria-label="Estado de conexiones">
        <article className="ops-cell">
          <div className="ops-label">Páginas conectadas</div>
          <div className="ops-value">{groups.length}</div>
          <div className="ops-meta">Tienen atajos a otras páginas</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Atajos</div>
          <div className="ops-value">{jumpCount}</div>
          <div className="ops-meta">En la lista de abajo</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Mes activo</div>
          <div className="ops-value ops-value-sm">{state.activeMonth?.label || "—"}</div>
          <div className="ops-meta">Los atajos de semana abren este mes</div>
        </article>
      </section>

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
        <button type="button" className="ghost" disabled={!canEditPalette} onClick={() => onUiPrefsChange({ ...uiPrefs, workspaceWidth: "fluid", navWidth: 232 })}>Restaurar distribución</button>
      </section>

      <section className="apariencia-block" aria-labelledby="apariencia-heading">
        <header className="apariencia-head">
          <div>
            <h2 id="apariencia-heading">Apariencia / Colores</h2>
            <p className="hint">
              Elige una paleta o ajusta cada color. Cambia todo el panel y se queda en este navegador.
            </p>
          </div>
          {canEditPalette ? (
            <button type="button" className="ghost apariencia-reset" onClick={resetColors}>
              Restablecer colores
            </button>
          ) : null}
        </header>

        <div className="palette-grid" role="list" aria-label="Paletas predefinidas">
          {COLOR_PALETTES.map((palette) => {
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
          <p className="hint apariencia-custom-note" role="status">
            Tokens personalizados sobre «{COLOR_PALETTES.find((p) => p.id === resolved.paletteId)?.name || resolved.paletteId}».
          </p>
        ) : null}

        {!!contrastIssues.length && (
          <div className="palette-contrast-warning" role="status">
            <strong>Contraste insuficiente</strong>
            <p>Estos pares no alcanzan 4.5:1 para texto normal. Ajusta sus colores o restaura la paleta.</p>
            <ul>{contrastIssues.map(issue => <li key={issue.label}>{issue.label}: {issue.ratio.toFixed(2)}:1</li>)}</ul>
          </div>
        )}
        <div className="token-tweak" aria-label="Ajustar tokens clave">
          {KEY_TOKEN_FIELDS.map((field) => (
            <label key={field} className="token-tweak-row">
              <span className="token-tweak-label">{KEY_TOKEN_LABELS[field]}</span>
              <span className="token-tweak-controls">
                <input
                  type="color"
                  value={normalizeColorInput(keyTokens[field])}
                  disabled={!canEditPalette}
                  aria-label={`${KEY_TOKEN_LABELS[field]} color`}
                  onChange={(event) => tweakToken(field, event.target.value)}
                />
                <input
                  type="text"
                  className="token-tweak-hex"
                  spellCheck={false}
                  value={keyTokens[field] || ""}
                  disabled={!canEditPalette}
                  aria-label={`${KEY_TOKEN_LABELS[field]} hex`}
                  onChange={(event) => {
                    const next = event.target.value.trim();
                    if (/^#[0-9a-fA-F]{6}$/.test(next)) tweakToken(field, next);
                  }}
                />
              </span>
            </label>
          ))}
        </div>
      </section>
      </>
      )}

      <h2>Conexiones</h2>
      <p className="hint">
        Todos los atajos entre páginas. El panel lateral muestra solo los de la página donde estás;
        aquí está la lista completa. También puedes buscarlos con ⌘/Ctrl+K.
      </p>

      <div className="conexiones-board" role="list">
        {groups.map((group) => (
          <section className="conexiones-group" key={group.id} role="listitem">
            <header className="conexiones-group-head">
              <h3>{group.title}</h3>
              <a className="conexiones-open" href={`#${group.route.split("#")[0]}`}>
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
    </main>
  );
}

function normalizeColorInput(hex) {
  if (typeof hex === "string" && /^#[0-9a-fA-F]{6}$/i.test(hex)) return hex.toLowerCase();
  return "#000000";
}


