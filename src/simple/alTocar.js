/**
 * Las barras de pestañas cambian de pantalla al apoyar el dedo, como la barra de
 * pestañas del iPhone, y no al levantarlo: un toque corto ya basta y no hay que
 * sostener ni apretar. El clic que el navegador manda al soltar se ignora, para
 * no ir dos veces. Ratón, teclado y lectores de pantalla siguen igual (clic).
 *
 * Devuelve cómo dejar de escuchar.
 */
export const MARGEN_CLIC_MS = 1000;

export function cambiarAlTocar(nav) {
  if (!nav || typeof window === "undefined" || !("PointerEvent" in window)) return () => {};
  let ya = null;

  const alApoyar = (event) => {
    if (event.pointerType !== "touch" || !event.isPrimary || event.button > 0) return;
    // Horizontally scrollable bars must let the browser distinguish a swipe
    // from a tap. A touch-down route change would turn a scroll into navigation.
    if (nav.classList.contains("pf-ordered-tabs") && nav.scrollWidth > nav.clientWidth + 1) return;
    const link = event.target.closest?.("a[href]");
    if (!link || !nav.contains(link) || link.getAttribute("aria-current") === "page") return;
    ya = null;
    link.click();
    ya = { hasta: event.timeStamp + MARGEN_CLIC_MS };
  };

  // En captura: el clic de después no llega ni a la marca ni a la navegación.
  const alSoltar = (event) => {
    if (!ya || !event.isTrusted) return;
    const tarde = event.timeStamp > ya.hasta;
    ya = null;
    if (tarde || !event.target.closest?.("a[href]")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  nav.addEventListener("pointerdown", alApoyar);
  nav.addEventListener("click", alSoltar, true);
  return () => {
    nav.removeEventListener("pointerdown", alApoyar);
    nav.removeEventListener("click", alSoltar, true);
  };
}
