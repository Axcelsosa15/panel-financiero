import { useState } from "react";
import { aplicarVidrio, guardarVidrio, vidrioActivo } from "./vidrio.js";
import "./vidrio.css";

// Antes del primer render, para que las barras no cambien de sitio al abrir.
aplicarVidrio(vidrioActivo());

const NOTA = "Las barras, menús y hojas flotan como vidrio en todas las apariencias: modo diario y panel completo. Solo cambia cómo se ve en este dispositivo: tus datos, pestañas y botones siguen igual.";

/** Interruptor de Ajustes, uno para todas las apariencias. `clasico` = se pinta con las piezas del panel completo. */
export default function VidrioAjuste({ clasico = false }) {
  const [activo, setActivo] = useState(vidrioActivo);
  const elegir = (valor) => { guardarVidrio(valor); setActivo(valor); };
  const boton = (valor, texto) => (
    <button type="button" aria-pressed={activo === valor} onClick={() => elegir(valor)}
      className={clasico ? (activo === valor ? "" : "ghost") : (activo === valor ? "is-on" : "")}>{texto}</button>
  );
  const botones = <>{boton(false, "Apagado")}{boton(true, "Encendido")}</>;
  if (clasico) {
    return (
      <section className="panel" aria-labelledby="vidrio-title">
        <h2 id="vidrio-title">Vidrio flotante</h2>
        <div className="vidrio-clasico-botones" role="group" aria-label="Vidrio flotante">{botones}</div>
        <p className="hint">{NOTA}</p>
      </section>
    );
  }
  return (
    <section className="s-card s-vidrio-ajuste" aria-labelledby="s-vidrio-title">
      <div><p className="s-eyebrow">Apariencia</p><h2 id="s-vidrio-title">Vidrio flotante</h2></div>
      <div className="s-seg" role="group" aria-label="Vidrio flotante">{botones}</div>
      <p className="s-hint">{NOTA}</p>
    </section>
  );
}
