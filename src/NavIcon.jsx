/* Functional navigation glyphs: local, dependency-free, consistent 24px grid. */
const paths = {
  "/hoy": "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  "/panorama": "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "/detalle": "M4 7h16M4 12h16M4 17h16M8 4v6M16 9v6M10 14v6",
  "/mes": "M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 17h2",
  "/presupuesto": "M5 3h14v18H5zM8 7h8M8 11h3M8 15h3M14 11h2M14 15h2M8 18h8",
  "/proximos": "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2",
  "/mapa-financiero": "M3 3h7v7H3zM14 14h7v7h-7zM10 6h7v8M6 10v7h8M14 6l3 3 3-3M6 14l3 3-3 3",
  "/anual": "M3 20h18M5 17v-5h3v5M11 17V8h3v9M17 17V4h3v13",
  "/cheque": "M3 5h18v14H3zM3 9h18M6 14h5M15 14l2 2 3-4",
  "/cuentas": "M3 7l9-4 9 4M5 9h14M6 10v7M12 10v7M18 10v7M3 19h18",
  "/deudas": "M3 6h18v13H3zM3 10h18M6 15h4M15 15h3",
  "/balance": "M12 3v17M5 6h14M5 6l-3 7h6L5 6zm14 0-3 7h6l-3-7zM7 21h10",
  "/equity": "M3 18l6-6 4 4 8-9M16 7h5v5M3 21h18",
  "/prop-firms": "M4 12h3l3-6 4 12 3-6h3M3 3h18v18H3z",
  "/etapas": "M4 20v-5h5v-5h5V5h6M17 2l3 3-3 3",
  "/ayuda": "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9 9a3 3 0 1 1 4 2.8c-1 .4-1 1-1 2M12 17h.01",
  "/simulador": "M5 3h14v18H5zM8 6h8v4H8zM8 14h1M12 14h1M16 14h.01M8 17h1M12 17h1M16 17h.01",
  "/categorias": "M3 4h9l9 9-8 8-10-10zM7 8h.01",
  "/ajustes": "M4 6h16M4 12h16M4 18h16M9 3v6M15 9v6M8 15v6",
};

export default function NavIcon({ href, fallback }) {
  const d = paths[href];
  if (!d) return <span className="nav-icon nav-icon-fallback" aria-hidden="true">{fallback}</span>;
  return <svg className="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>;
}
