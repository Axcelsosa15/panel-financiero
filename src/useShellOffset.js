import { useEffect, useRef } from "react";

/**
 * Sticky side panel offset = measured sticky header height (not a fixed rem guess).
 * Owns the --shell-offset CSS variable; unrelated to nav/conexiones content.
 *
 * Rendimiento: --shell-offset vive en <html>, así que cada escritura invalida el
 * estilo del documento entero y cada getBoundingClientRect fuerza un layout
 * síncrono. En una página con miles de nodos eso cuesta cientos de ms, así que
 * aquí se escribe solo cuando la altura cambia de verdad.
 */
export function useShellOffset({ shellCollapsed, density, route, editMode }) {
  // Sobrevive a los re-runs del efecto: sin esto, cada cambio de ruta reescribiría
  // el mismo valor y volvería a invalidar el layout sin motivo.
  const applied = useRef(null);

  useEffect(() => {
    const shell = document.querySelector(".shell-top");
    if (!shell) return undefined;
    const root = document.documentElement;
    const apply = () => {
      const height = Math.ceil(shell.getBoundingClientRect().height);
      // Tolerancia de 1px a propósito. El indicador «Guardando…» hace crecer la
      // línea de contexto ~1.14px durante un frame en CADA edición (la «…» tira
      // de una tipografía de respaldo más alta, y con align-items: baseline eso
      // manda sobre el line-height). Reaccionar a ese píxel reescribía
      // --shell-offset en <html> dos veces por edición, y cada escritura
      // invalida el estilo del documento entero: medido, >100 ms por edición en
      // una página con ~10.000 nodos. El desfase queda acotado a 1px, que en un
      // offset sticky no se ve, y cualquier cambio real (colapsar el shell,
      // aparecer la tira de datos) son decenas de px y sí se aplica.
      if (applied.current != null && Math.abs(applied.current - height) <= 1) return;
      applied.current = height;
      root.style.setProperty("--shell-offset", `${height}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(shell);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
      // La variable NO se borra aquí a propósito: borrarla y volver a ponerla en
      // cada re-run provocaba dos invalidaciones de layout por navegación. El
      // siguiente run la deja en su valor correcto.
    };
  }, [shellCollapsed, density, route, editMode]);
}
