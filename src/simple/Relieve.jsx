import { useEffect, useRef } from "react";
import { iniciarRelieve } from "./relieve.js";
import "./relieve.css";

/** Lienzo del fondo Relieve. Empieza después de la primera pintura, para no retrasar la apertura. */
export function Relieve({ onDisponible }) {
  const ref = useRef(null);
  useEffect(() => {
    let soltar = null;
    // Al quitar el lienzo React suelta el ref antes de limpiar este efecto: la espera puede vencer en medio.
    const inicio = setTimeout(() => { if (ref.current) soltar = iniciarRelieve(ref.current, onDisponible); }, 200);
    return () => { clearTimeout(inicio); soltar?.(); };
  }, [onDisponible]);
  return <canvas className="s-relieve" ref={ref} aria-hidden="true" />;
}

/** Interruptor de Ajustes del modo diario. */
export function RelieveAjuste({ activo, disponible, onElegir }) {
  const boton = (valor, texto) => (
    <button type="button" aria-pressed={activo === valor} className={activo === valor ? "is-on" : ""} onClick={() => onElegir(valor)}>{texto}</button>
  );
  return (
    <section className="s-card s-vidrio-ajuste" aria-labelledby="s-relieve-title">
      <div><p className="s-eyebrow">Apariencia</p><h2 id="s-relieve-title">Fondo Relieve</h2></div>
      <div className="s-seg" role="group" aria-label="Fondo Relieve">{boton(false, "Apagado")}{boton(true, "Encendido")}</div>
      <p className="s-hint">
        {activo && disponible === false
          ? "Este dispositivo no puede dibujarlo, así que ves el fondo de siempre."
          : "Curvas de nivel en capas, con luz y sombra, que se mueven despacio detrás del modo diario, solo en este dispositivo. Con «Reducir movimiento» se quedan quietas. Apágalo si quieres cuidar la batería."}
      </p>
    </section>
  );
}
