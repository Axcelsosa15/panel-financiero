import { useEffect, useState } from "react";
import { aplicarVidrio, guardarVidrio, vidrioActivo, estadoVidrio, sincronizarVidrio, VIDRIO_KEY } from "./vidrio.js";
import "./vidrio.css";

// Antes del primer render, para que las barras no cambien de sitio al abrir.
aplicarVidrio(vidrioActivo());
// The appearance also changes while another page is mounted in this tab.
// Register once at module load, before the settings control subscribes.
const isGlassStorage=event=>{
  if(event.key!==VIDRIO_KEY&&event.key!==null)return false;
  try{return !event.storageArea||event.storageArea===globalThis.localStorage;}catch{return false;}
};
if(typeof window!=="undefined")window.addEventListener("storage",event=>{if(isGlassStorage(event))sincronizarVidrio();});

const NOTA = "Las barras, menús y hojas flotan como vidrio en todas las apariencias: modo diario y panel completo. Solo cambia cómo se ve en este dispositivo: tus datos, pestañas y botones siguen igual.";

/** Interruptor de Ajustes, uno para todas las apariencias. `clasico` = se pinta con las piezas del panel completo. */
export default function VidrioAjuste({ clasico = false }) {
  const [{activo,guardado}, setEstado] = useState(()=>estadoVidrio());
  useEffect(()=>{
    const refresh=event=>{if(isGlassStorage(event))setEstado(estadoVidrio());};
    window.addEventListener("storage",refresh);
    return ()=>window.removeEventListener("storage",refresh);
  },[]);
  const elegir = (valor) => setEstado({activo:valor,guardado:guardarVidrio(valor)});
  const warning=!guardado?<p role="alert" className={clasico?"hint":"s-hint"}>No se pudo confirmar la preferencia guardada. El cambio se aplica solo en esta pestaña; vuelve a pulsar para reintentar.</p>:null;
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
        <p className="hint">{NOTA}</p>{warning}
      </section>
    );
  }
  return (
    <section className="s-card s-vidrio-ajuste" aria-labelledby="s-vidrio-title">
      <div><p className="s-eyebrow">Apariencia</p><h2 id="s-vidrio-title">Vidrio flotante</h2></div>
      <div className="s-seg" role="group" aria-label="Vidrio flotante">{botones}</div>
      <p className="s-hint">{NOTA}</p>{warning}
    </section>
  );
}
