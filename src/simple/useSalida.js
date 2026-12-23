import { useEffect, useState } from "react";

const sinMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Deja montada una hoja mientras sale (React la quitaba de golpe).
 * `ms` tiene que ser al menos lo que dura la salida en simple.css.
 * Con «reducir movimiento» se va al instante, como siempre.
 */
export function useSalida(abierta, ms = 180) {
  const [montada, setMontada] = useState(abierta);
  if (abierta && !montada) setMontada(true);
  useEffect(() => {
    if (abierta || !montada) return undefined;
    const timer = setTimeout(() => setMontada(false), ms);
    return () => clearTimeout(timer);
  }, [abierta, montada, ms]);
  if (!abierta && sinMovimiento()) return { montada: false, saliendo: false };
  return { montada: abierta || montada, saliendo: !abierta && montada };
}
