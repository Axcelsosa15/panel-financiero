/**
 * Una cifra que se toca y abre la hoja «¿De dónde sale?» (TrazaHoja.jsx) fuera
 * de Para gastar. La traza se arma al tocar, no en cada pintada: en Cuentas hay
 * una por fila. Si falla, la cifra sigue ahí y el error queda anotado.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { money } from "./format.js";
import { anotarError } from "./registroErrores.js";
import TrazaHoja from "./TrazaHoja.jsx";
import "./disponibilidad.css";
import "./cifraTraza.css";

const val = (value) => money(value, { digits: 2 });
// \u2060 une el signo a su importe, como en Para gastar.
const conSigno = (value) => (value < 0 ? `−\u2060${val(-value)}` : val(value));

function armar(traza) {
  try {
    return traza();
  } catch (error) {
    anotarError(error, "trazabilidad");
    return null;
  }
}

/**
 * @param {() => object|null} traza  arma los renglones; null si no hay qué explicar
 * @param {string} nombre  qué cifra es, para el lector de pantalla
 */
export default function CifraTraza({ traza, nombre, children }) {
  const boton = useRef(null);
  // Dónde sale la hoja: el marco del diseño nuevo, que traduce los enlaces, o body.
  const [lugar, setLugar] = useState(null);
  const datos = useMemo(()=>lugar ? armar(traza) : null,[lugar,traza]);
  const [sinDesglose,setSinDesglose]=useState(false);
  const avisoId=useId();
  useEffect(()=>{
    if(lugar&&!datos){
      setLugar(null);
      setSinDesglose(true);
    }
  },[lugar,datos]);
  const parar = (event) => event.stopPropagation();
  return (
    <>
      <button ref={boton} type="button" className="cifra-traza ghost" aria-haspopup="dialog" aria-description={`Ver de dónde sale ${nombre}`} aria-describedby={sinDesglose?avisoId:undefined}
        onClick={() => {setSinDesglose(false); setLugar(boton.current.closest(".simple") || document.body);}}>
        {children}
      </button>
      {sinDesglose?<span className="hint" id={avisoId} role="status">Desglose no disponible. Inténtalo de nuevo.</span>:null}
      {datos ? createPortal(
        // Un toque en la hoja no es un toque en la fila de la que salió.
        <div className="disp cifra-traza-marco" onPointerDown={parar} onTouchStart={parar} onKeyDown={parar}>
          <TrazaHoja traza={datos} val={val} conSigno={conSigno} origenRef={boton} onClose={() => setLugar(null)} />
        </div>,
        lugar,
      ) : null}
    </>
  );
}
