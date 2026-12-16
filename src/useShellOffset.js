import { useEffect } from "react";

/**
 * Sticky side panel offset = measured sticky header height (not a fixed rem guess).
 * Owns the --shell-offset CSS variable; unrelated to nav/conexiones content.
 */
export function useShellOffset({ shellCollapsed, density, state, route, editMode }) {
  useEffect(() => {
    const shell = document.querySelector(".shell-top");
    if (!shell) return undefined;
    const root = document.documentElement;
    const apply = () => {
      const height = Math.ceil(shell.getBoundingClientRect().height);
      root.style.setProperty("--shell-offset", `${height}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(shell);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
      root.style.removeProperty("--shell-offset");
    };
  }, [shellCollapsed, density, state, route, editMode]);
}
