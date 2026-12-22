/**
 * Ajustes: cálculos puros para la página (sin React), para poder probarlos.
 */

/** Quita acentos y pasa a minúsculas para comparar textos de búsqueda. */
export function plainText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Filtra los grupos de atajos por texto. Si el texto coincide con el nombre de
 * la página se quedan todos sus atajos; si no, solo los atajos que coinciden.
 * Devuelve { groups, linkCount }.
 */
export function filterLinkGroups(groups, query) {
  const list = Array.isArray(groups) ? groups : [];
  const needle = plainText(query);
  if (!needle) {
    return { groups: list, linkCount: list.reduce((sum, g) => sum + (g.links?.length || 0), 0) };
  }
  const out = [];
  for (const group of list) {
    const links = group.links || [];
    if (plainText(group.title).includes(needle)) {
      out.push(group);
      continue;
    }
    const hits = links.filter((link) =>
      plainText(`${link.label || ""} ${link.hint || ""}`).includes(needle));
    if (hits.length) out.push({ ...group, links: hits });
  }
  return { groups: out, linkCount: out.reduce((sum, g) => sum + g.links.length, 0) };
}

/**
 * Lee lo que la persona escribe en la casilla del color y devuelve "#RRGGBB"
 * en mayúsculas, o null si todavía no es un color completo. Acepta el número
 * con o sin "#" y la forma corta de 3 cifras ("#0af" → "#00AAFF").
 */
export function parseHexDraft(value) {
  const raw = String(value ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toUpperCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw.split("").map((c) => c + c).join("").toUpperCase()}`;
  }
  return null;
}

/** Campos que la persona cambió respecto a la paleta base. */
export function customizedFields(baseTokens, overrides, fields) {
  if (!overrides || typeof overrides !== "object") return [];
  return (fields || []).filter((field) => {
    const value = overrides[field];
    if (!value) return false;
    return String(value).toUpperCase() !== String(baseTokens?.[field] || "").toUpperCase();
  });
}

export const DEFAULT_LAYOUT = { workspaceWidth: "fluid", navWidth: 232 };

/** true cuando la distribución ya está como viene de fábrica. */
export function layoutIsDefault(prefs) {
  return (prefs?.workspaceWidth || DEFAULT_LAYOUT.workspaceWidth) === DEFAULT_LAYOUT.workspaceWidth
    && Number(prefs?.navWidth || DEFAULT_LAYOUT.navWidth) === DEFAULT_LAYOUT.navWidth;
}

export const RESET_PHRASE = "BORRAR TODO";

/** No iniciar un reemplazo si la nube aún no confirmó qué hogar está activo. */
export function resetBlocker({ supported, configured, status, online = true, phrase = "", busy = false }) {
  if (!supported) return "El reinicio está disponible en la versión de navegador.";
  if (busy) return "Operación en curso.";
  if ((configured || status?.email) && (!online || status?.state !== "ok")) {
    return "Primero conecta y sincroniza tu cuenta. No borraremos un hogar sin confirmar.";
  }
  if (phrase.trim() !== RESET_PHRASE) return "Escribe BORRAR TODO para confirmar.";
  return "";
}
