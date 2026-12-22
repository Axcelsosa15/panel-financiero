/** Texto corto del error para la pantalla del borde (ErrorBoundary.jsx). */
export function errorSummary(error) {
  const raw = error && typeof error === "object" ? error.message : error;
  const text = String(raw ?? "").trim();
  if (!text) return "Error sin mensaje";
  return text.length > 300 ? `${text.slice(0, 297)}…` : text;
}
