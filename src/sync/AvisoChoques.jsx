import { useState } from "react";
import { api } from "../api.js";
import { cuenta } from "../format.js";
import { leerChoques, MAX_CHOQUES } from "./choques.js";
import { tituloChoque, valorChoque } from "./textoChoque.js";

const A_LA_VISTA = 3;

/**
 * Dos aparatos cambiaron el mismo dato y solo podía quedar uno. Sale en los
 * dos hasta que se elige: antes el otro valor desaparecía sin decir nada.
 */
export default function AvisoChoques({ state, save }) {
  const [todos, setTodos] = useState(false);
  const choques = leerChoques(state?.settings);
  if (!choques.length) return null;
  const decidir = (choque, usar) => save(() => api.resolveSyncConflict(choque.id, { usar }));
  return (
    <section className="aviso-eleccion aviso-choques" aria-label="Cambios que chocaron">
      <p><strong>Cambiaste lo mismo en dos aparatos.</strong> Quedó un valor; el otro está aquí por si era el bueno.</p>
      {choques.length >= MAX_CHOQUES && <p className="hint">Este historial conserva hasta {MAX_CHOQUES} cambios que chocaron. Si hubo más, revisa las versiones guardadas antes de decidir.</p>}
      <ul>
        {(todos ? choques : choques.slice(0, A_LA_VISTA)).map((choque) => {
          const titulo = tituloChoque(choque);
          const queda = valorChoque(choque, choque.queda, state);
          const descartado = valorChoque(choque, choque.descartado, state);
          // Un nombre o una nota larga no cabe en un botón; ya se lee al lado.
          const usar = descartado.length <= 16 ? `Usar ${descartado}` : "Usar lo descartado";
          // A card boundary needs its explicit current-link confirmation in
          // Cuentas, not the generic conflict resolver's raw field change.
          const reviewKind=choque.lista==="accounts"&&choque.ruta[0]==="kind"&&
            (choque.queda==="tarjeta")!==(choque.descartado==="tarjeta")&&Number.isSafeInteger(choque.fila)&&choque.fila>0;
          return (
            <li key={choque.id}>
              <span><strong>{titulo}</strong><br />Quedó {queda}. Se descartó {descartado}.</span>
              {reviewKind?<a className="s-link" href={`#/cuentas#cuenta-${choque.fila}`}>Revisar cuenta →</a>:<button type="button" aria-label={`${usar} en ${titulo}`} onClick={() => decidir(choque, true)}>{usar}</button>}
              <button type="button" aria-label={`Dejar como está ${titulo}`} onClick={() => decidir(choque, false)}>Dejar como está</button>
            </li>
          );
        })}
      </ul>
      {!todos && choques.length > A_LA_VISTA ? (
        <button type="button" onClick={() => setTodos(true)}>Ver {cuenta(choques.length - A_LA_VISTA, "cambio más", "cambios más")}</button>
      ) : null}
    </section>
  );
}
