import { Cloud } from "./Cloud";
import { isClientStore } from "./api";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./cloud.css";

createRoot(document.getElementById("root")).render(isClientStore ? <Cloud><App /></Cloud> : <App />);
