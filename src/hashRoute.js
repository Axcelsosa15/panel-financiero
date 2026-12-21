/**
 * Split a panel hash payload (`/path` or `/path#anchor`) into path + section id.
 * The browser hash is everything after the first `#`, so `#/cuentas#transferencia`
 * becomes raw `/cuentas#transferencia`.
 */
export function parseHashRoute(raw) {
  const full = raw || "/";
  const cut = full.indexOf("#");
  if (cut === -1) return { path: full || "/", anchor: "" };
  return { path: full.slice(0, cut) || "/", anchor: full.slice(cut + 1) };
}

/**
 * Id numérico de un ancla de dato (`#mov-41`, `#deuda-7`).
 * `hash` es el hash completo (`#/plan/mes/3#mov-41`) o solo el ancla.
 */
export function anchorRecordId(prefix, hash = typeof window === "undefined" ? "" : window.location.hash) {
  const raw = String(hash || "").replace(/^#/, "");
  const cut = raw.indexOf("#");
  const anchor = cut === -1 ? raw : raw.slice(cut + 1);
  const match = anchor.match(new RegExp(`^${prefix}-(\\d+)$`));
  return match ? Number(match[1]) : null;
}
