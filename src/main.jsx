import { createRoot } from "react-dom/client";
import App from "./App";
import AutoUpdate from "./AutoUpdate.jsx";
import { applyPaletteFromPrefs } from "./colorPalettes";
import { loadUiPrefs } from "./uiPrefs";
import "./styles.css";
import "./workspace.css";
import "./tableWorkspace.css";
import "./panelWorkspace.css";
import "./designSystem.css";
import "./mobile.css";

/* Apply saved palette before first paint to avoid a flash of the stylesheet default. */
applyPaletteFromPrefs(loadUiPrefs());

/* Service worker solo-push (notificación inteligente): no cachea la app,
   así que no pelea con la actualización automática. Solo en producción. */
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
    .catch(() => {});
}

createRoot(document.getElementById("root")).render(<><App /><AutoUpdate /></>);

