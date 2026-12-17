/**
 * Hook del marco: mantiene reescritos los enlaces de una pieza vieja.
 *
 * Vive aparte de `frameLinks.js` porque esto importa React y las pruebas
 * (`server/verify-*.js`) corren sin `node_modules`: la decisión de qué href
 * poner se prueba allá, pura; aquí solo queda el enganche al DOM.
 */
import { useLayoutEffect } from "react";
import { applyFrameLinks } from "./frameLinks.js";

/**
 * Mantiene reescritos los enlaces de un trozo del marco.
 *
 * Se usa `useLayoutEffect` (no `useEffect`) para que el `href` ya esté
 * corregido antes de que se pinte: si se pintara el viejo, aunque fuera un
 * fotograma, la barra de estado y un ⌘+clic muy rápido verían la ruta vieja.
 * El observador cubre lo que React vuelva a escribir después.
 *
 * @param {{current: Element|null}} ref  contenedor de la pieza vieja
 * @param {unknown} token  cambia cuando cambia el contenido (ruta, estado…)
 */
export function useFrameLinks(ref, token) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    applyFrameLinks(root);
    if (typeof MutationObserver !== "function") return undefined;
    const observer = new MutationObserver(() => applyFrameLinks(root));
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href"],
    });
    return () => observer.disconnect();
  }, [ref, token]);
}
