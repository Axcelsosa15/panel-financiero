/** Sparse loading placeholder — light bars, not full chrome. */
export default function LoadingSkeleton({ animated = true } = {}) {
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
