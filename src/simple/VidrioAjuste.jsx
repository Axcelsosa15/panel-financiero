import { useState } from "react";
import { aplicarVidrio, guardarVidrio, vidrioActivo } from "./vidrio.js";
import "./vidrio.css";

// Antes del primer render, para que las barras no cambien de sitio al abrir.
aplicarVidrio(vidrioActivo());

/** Interruptor de Ajustes. Encima de cualquier versión del diseño. */
export default function VidrioAjuste() {
  const [activo, setActivo] = useState(vidrioActivo);
  const elegir = (valor) => { guardarVidrio(valor); setActivo(valor); };
  return (
    <section className="s-card s-vidrio-ajuste" aria-labelledby="s-vidrio-title">
      <div><p className="s-eyebrow">Apariencia</p><h2 id="s-vidrio-title">Vidrio flotante</h2></div>
      <div className="s-seg" role="group" aria-label="Vidrio flotante">
        <button type="button" aria-pressed={!activo} className={!activo ? "is-on" : ""} onClick={() => elegir(false)}>Apagado</button>
        <button type="button" aria-pressed={activo} className={activo ? "is-on" : ""} onClick={() => elegir(true)}>Encendido</button>
      </div>
      <p className="s-hint">Las barras y el botón + flotan como vidrio sobre el modo diario. Solo cambia la apariencia en este dispositivo: tus datos, pestañas y botones siguen igual.</p>
    </section>
  );
}
