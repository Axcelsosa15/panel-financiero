import { useState } from "react";
import { deviceCopies, forgetDeviceCopies } from "./cloud.js";
import useSyncStatus from "./useSyncStatus.js";

/**
 * Tras cerrar sesión: si quedó algo guardado aparte en este aparato (cambios sin
 * subir o el respaldo de Guía), deja borrarlo con una confirmación. Nada se borra solo.
 */
export default function ForgetDeviceCopies() {
  useSyncStatus(); // vuelve a pintar cuando cambia el estado (por ejemplo, tras borrar)
  const [confirm, setConfirm] = useState(false);
  if (deviceCopies() === 0) return null;
  if (!confirm) {
    return <button className="s-link-btn" type="button" onClick={() => setConfirm(true)}>Borrar lo guardado en este aparato</button>;
  }
  return (
    <div className="s-stack-sm">
      <p>Se borra de este aparato lo que no se alcanzó a subir y el respaldo de Guía. Lo que está en tu cuenta no se toca.</p>
      <div className="s-actions-inline">
        <button className="s-primary" type="button" onClick={() => { forgetDeviceCopies(); setConfirm(false); }}>Sí, borrar de este aparato</button>
        <button className="s-ghost" type="button" onClick={() => setConfirm(false)}>No</button>
      </div>
    </div>
  );
}
