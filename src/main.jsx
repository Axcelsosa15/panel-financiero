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

createRoot(document.getElementById("root")).render(<><App /><AutoUpdate /></>);

