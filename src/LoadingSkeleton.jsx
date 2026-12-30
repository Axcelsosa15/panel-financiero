import { useEffect } from "react";
import { esqueletoVisto } from "./vigilantes.js";

/** Sparse loading placeholder — light bars, not full chrome. */
export default function LoadingSkeleton({ animated = true } = {}) {
  // Sin animación es el que tapa una página ya con la app abierta.
  useEffect(() => (animated ? undefined : esqueletoVisto()), [animated]);
  return (
    <div className={animated ? "loading-skeleton" : "loading-skeleton is-static"} role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando el panel…</span>
      <div className="skel skel-title" />
      <div className="skel skel-line" />
      <div className="skel skel-line skel-short" />
      <div className="skel-row" aria-hidden="true">
        <div className="skel skel-block" />
        <div className="skel skel-block" />
        <div className="skel skel-block" />
      </div>
    </div>
  );
}
