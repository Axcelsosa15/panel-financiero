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
