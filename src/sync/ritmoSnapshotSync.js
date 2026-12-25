/**
 * Publica el snapshot de ritmo en Supabase (`ritmo_snapshot`, una fila por
 * persona) después de cada sincronización confirmada del hogar. Lo consumen
 * el widget de Scriptable y la Edge Function de notificaciones.
 *
 * Degradación elegante, siempre: si la tabla todavía no existe (migración
 * sin aplicar), si no hay red o si Supabase contesta mal, esto se calla y el
 * panel sigue como si nada. El snapshot es un espejo para fuera de la app;
 * jamás debe romper un guardado ni la sincronización.
 */
import { clientApi } from "../clientStore.js";
import { ritmoSnapshotDeEstado, snapshotCambioMaterial } from "../ritmoSnapshot.js";

let publicando = false;
// Lo pedido mientras otra publicación va en marcha: se hace al terminar esa.
// Sin esto, el segundo de dos gastos seguidos no llegaba al widget.
let pendiente = null;
let ultimoPublicado = null;

/**
 * Sube el snapshot si cambió algo material y avisa a la Edge Function
 * `ritmo-push` para que evalúe los umbrales (80 % / 100 % / mes en exceso).
 * Si la función aún no está desplegada, el aviso falla en silencio.
 * @returns {Promise<boolean>} si se subió un snapshot nuevo
 */
export async function publicarSnapshotRitmo(supabase, ownerId) {
  if (!supabase || !ownerId) return false;
  if (publicando) {
    pendiente = [supabase, ownerId];
    return false;
  }
  publicando = true;
  let subio = false;
  try {
    let turno = [supabase, ownerId];
    while (turno) {
      pendiente = null;
      subio = (await publicarUna(...turno)) || subio;
      turno = pendiente;
    }
  } finally {
    publicando = false;
  }
  return subio;
}

async function publicarUna(supabase, ownerId) {
  try {
    const state = await clientApi.state();
    const snapshot = ritmoSnapshotDeEstado(state);
    if (!snapshotCambioMaterial(ultimoPublicado, snapshot)) return false;

    const { data: fila, error: errorLectura } = await supabase
      .from("ritmo_snapshot")
      .select("snapshot")
      .eq("user_id", ownerId)
      .maybeSingle();
    if (errorLectura) return false; // tabla sin aplicar o sin red: silencio
    if (!snapshotCambioMaterial(fila?.snapshot, snapshot)) {
      ultimoPublicado = snapshot;
      return false;
    }

    const { error } = await supabase.from("ritmo_snapshot").upsert(
      {
        user_id: ownerId,
        snapshot,
        anterior: fila?.snapshot ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) return false;
    ultimoPublicado = snapshot;

    // Evaluación de notificaciones por cruce de umbral. Sin función
    // desplegada o sin claves VAPID esto no hace nada, y está bien.
    try {
      await supabase.functions.invoke("ritmo-push", {
        body: { modo: "cruces", user_id: ownerId },
      });
    } catch {
      // La notificación es un extra; el guardado ya quedó confirmado.
    }
    return true;
  } catch {
    return false;
  }
}

/** Al cerrar sesión, el próximo usuario no hereda el «ya publicado». */
export function olvidarSnapshotPublicado() {
  ultimoPublicado = null;
  pendiente = null;
}
