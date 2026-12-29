import { useState } from "react";
import { isClientStore } from "./api";
import { downloadDamagedCopy, downloadPriorDamagedCopy } from "./downloadBackup";
import { readDamagedText, readPriorDamagedText } from "./storageSafety";

/**
 * Lo guardado no se puede leer. Antes se mandaba a la consola del navegador,
 * que el iPhone no tiene; ahora se descarga aquí mismo.
 */
export default function CopiaDanada({ className }) {
  const [copies]=useState(()=>isClientStore?{
    current:Boolean(readDamagedText()),prior:Boolean(readPriorDamagedText()),
  }:{current:false,prior:false});
  if(!copies.current&&!copies.prior)return null;
  const download=fn=>{try{fn();}catch(error){alert(error.message||"No se pudo descargar");}};
  return (
    <>
      {copies.current?<button type="button" className={className} onClick={()=>download(downloadDamagedCopy)}>Descargar copia dañada</button>:null}
      {copies.prior?<button type="button" className={className} onClick={()=>download(downloadPriorDamagedCopy)}>Descargar copia anterior apartada</button>:null}
    </>
  );
}
