import useSyncStatus from "./useSyncStatus.js";

/**
 * Mientras no elijas entre lo de la nube y lo de este aparato, nada se
 * sincroniza. La elección vive en Más: sin este aviso se podía anotar durante
 * días en un aparato sin enterarse de que no subía.
 *
 * Mira `choice` y no el estado: cada minuto se vuelve a intentar y el estado
 * pasa un momento por «Sincronizando…», y el aviso parpadeaba.
 */
export default function AvisoEleccion() {
  const { choice } = useSyncStatus();
  if (!choice) return null;
  return (
    <div className="aviso-eleccion" role="status">
      <span><strong>Este aparato no está sincronizando.</strong> Tiene datos distintos a los de la nube y falta que elijas cuáles usar. Lo que anotes se queda solo aquí.</span>
      <a href="#/mas">Elegir ahora →</a>
    </div>
  );
}
