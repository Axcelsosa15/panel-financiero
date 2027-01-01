import { createRoot } from "react-dom/client";
import App from "./App";
import AutoUpdate from "./AutoUpdate.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";
import { applyPaletteFromPrefs } from "./colorPalettes";
import { loadUiPrefs } from "./uiPrefs";
import { vigilarErrores } from "./registroErrores.js";
import { vigilarExperiencia } from "./vigilantes.js";
import { requestPersistentStorage } from "./persistentStorage.js";
import "./fonts.css";
import "./styles.css";
import "./workspace.css";
import "./tableWorkspace.css";
import "./panelWorkspace.css";
import "./designSystem.css";
import "./mobile.css";
import "./master/master.css";
import "./master/patrimonial.css";
import "./interaccion.css";
import "./motionPolish.css";
import "./shell.css";
import "./safeAreas.css";

/* Antes que nada: un fallo al arrancar también queda anotado. */
vigilarErrores();
vigilarExperiencia();

/* Pages y local: pedir que el navegador no borre el origen. Si no hay API o
   rechaza, la app arranca igual. El hogar activo sigue en localStorage. */
void requestPersistentStorage();

/* Apply saved palette before first paint to avoid a flash of the stylesheet default. */
applyPaletteFromPrefs(loadUiPrefs());

/* Safari de iPhone solo pinta :active si alguien escucha el toque. */
document.addEventListener("touchstart", () => {}, { passive: true });

/* En producción el service worker precarga el build (para abrir sin red) y
   recibe las notificaciones. updateViaCache: "none" para que GitHub Pages no
   deje el sw.js viejo pegado. La página decide cuándo activar la versión nueva. */
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
      updateViaCache: "none",
    })
    .catch(() => {});
}

/* El borde va solo alrededor de App: si una pantalla falla, el aviso de
   versión nueva (AutoUpdate) sigue funcionando para traer el arreglo. */
createRoot(document.getElementById("root")).render(<><ErrorBoundary><App /></ErrorBoundary><AutoUpdate /></>);

