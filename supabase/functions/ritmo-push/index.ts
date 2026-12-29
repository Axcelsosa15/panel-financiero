// Edge Function `ritmo-push`: envía la notificación inteligente de ritmo
// por Web Push (VAPID). Reglas y anti-spam en ./reglas.js y en
// docs/notificaciones-ritmo.md.
//
// Modos (POST JSON):
//   { "modo": "cruces", "user_id": "..." }  — lo llama el panel tras guardar;
//                                             evalúa 80 % / 100 % / mes-exceso.
//   { "modo": "reloj" }                     — lo llama pg_cron cada hora con
//                                             la service role key; resumen
//                                             hora local elegida (defecto 8 AM; reintenta 2 h), cierre configurable y mes-exceso
//                                             diferido tras el silencio.
//   { "modo": "prueba", "user_id": "..." }  — botón «Enviar prueba» del panel.
//
// Autorización: la plataforma verifica el JWT (verify_jwt por defecto).
// Aquí además se exige que el token sea del propio usuario o service role.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:)
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta la plataforma.
// La clave privada VAPID jamás va en el repo ni en el cliente.

import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import {
  enSilencio,
  horaYFechaEnZona,
  horaCierreAparato,
  horaMananaAparato,
  ordenarPorPrioridad,
  reglaCierre,
  reglaDeudaVence,
  reglaEncendida,
  reglaManana,
  reglaMesExcesoPendiente,
  reglasQueCruzan,
  validarConfigVapid,
  ttlAviso,
} from "./reglas.js";

type Suscripcion = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  zona_horaria: string | null;
  reglas: Record<string, boolean | number | null> | null;
};

// CORS: el panel vive en otro origen (GitHub Pages/Vercel) e invoca con
// supabase.functions.invoke. Sin estas cabeceras el navegador ejecuta el
// POST (la notificación llega) pero no puede leer la respuesta, y
// supabase-js lo reporta como fallo de envío: falso error en el panel.
// CORS no es autorización: el JWT de la plataforma y el chequeo de
// usuario de abajo quedan intactos.
const CABECERAS_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function responderJson(cuerpo: unknown, status = 200): Response {
  return Response.json(cuerpo, { status, headers: CABECERAS_CORS });
}

function supabaseAdmin() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

/** La respuesta de una lectura, o un error si la base no respondió. */
async function leer<T extends { error: unknown }>(consulta: PromiseLike<T>): Promise<T> {
  const respuesta = await consulta;
  if (respuesta.error) throw new Error("base-sin-respuesta");
  return respuesta;
}

/** Quién llama, según el JWT ya verificado por la plataforma. */
function llamante(req: Request): { sub: string | null; role: string | null } {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  try {
    const payload = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    return { sub: payload.sub ?? null, role: payload.role ?? null };
  } catch {
    return { sub: null, role: null };
  }
}

/**
 * Configura VAPID o explica qué falla sin enseñar valores: qué secreto
 * falta, cuál está mal formado o si el par no encaja. Antes un secreto mal
 * pegado reventaba setVapidDetails y el panel solo veía un non-2xx genérico.
 */
function configurarVapid() {
  const config = validarConfigVapid({
    publica: Deno.env.get("VAPID_PUBLIC_KEY"),
    privada: Deno.env.get("VAPID_PRIVATE_KEY"),
    subject: Deno.env.get("VAPID_SUBJECT"),
  });
  if (!config.ok) return config;
  try {
    webpush.setVapidDetails(config.subject, config.publica, config.privada);
  } catch {
    return { ok: false, error: "vapid-invalido", detalle: "par" } as const;
  }
  return { ok: true } as const;
}

/** One accepted or ambiguous provider request keeps its atomic claim. An
 * explicit provider rejection releases it; network/unknown outcome does not
 * retry, because the push service might already have accepted the message. */
async function evaluar(
  supabase: ReturnType<typeof supabaseAdmin>, userId: string, sub: Suscripcion,
  candidatas: { regla: string; body: string }[], fecha: string, hora: number, segundoDeHora:number,
  cierreNocturno = false,
): Promise<{enviadas:number;fallos:number}> {
  if (enSilencio(hora)) candidatas = cierreNocturno ? candidatas.filter(c=>c.regla==="manana-baja") : [];
  let enviadas = 0;
  const disponibles = candidatas.filter(c=>reglaEncendida(sub.reglas,c.regla));
  // One expense can cross two pace-related conditions. Preserve existing
  // priority: monthly/daily overrun first, then large expense, then 80%.
  // At precisely 100% the budget is exhausted, not exceeded; the existing
  // body stays truthful and a matching large-spend alert is not duplicated.
  const ritmo = disponibles.some(c=>c.regla==="mes-exceso"||c.regla==="umbral-100");
  const gasto = !ritmo&&disponibles.some(c=>c.regla==="gasto-grande");
  const relevantes=disponibles.filter(c=>!(ritmo&&c.regla==="gasto-grande")&&!(gasto&&c.regla==="umbral-80"));
  for (const {regla,body} of ordenarPorPrioridad(relevantes, relevantes.length)) {
    try{
      const {data: key} = await leer(supabase.rpc("ritmo_reservar_aviso_aparato", {
        p_user_id:userId,p_subscription_id:sub.id,p_regla:regla,p_fecha:fecha,
      }));
      if (!key) continue;
      try {
        // Scheduled messages expire within their useful local-hour window.
        const ttl=ttlAviso(regla,hora,segundoDeHora);
        await webpush.sendNotification(
          {endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},
          JSON.stringify({title:"Panel · tu día",body,tag:`ritmo-${fecha}-${regla}`,url:"./#hoy",regla}),
          {TTL:ttl},
        );
        enviadas++;
      } catch(error) {
        const status=(error as {statusCode?:number})?.statusCode;
        if (status===404||status===410) {
          await leer(supabase.from("push_subscriptions").delete().eq("user_id",userId).eq("id",sub.id));
          break;
        }
        if (status && [400,401,403,413,429].includes(status)) await leer(supabase.from("notificaciones_enviadas").delete().eq("user_id",userId).eq("regla",key).eq("fecha",fecha));
      }
    }catch{return {enviadas,fallos:1};}
  }
  return {enviadas,fallos:0};
}
async function subsDe(supabase: ReturnType<typeof supabaseAdmin>,userId:string):Promise<Suscripcion[]> {
  const {data}=await leer(supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth, zona_horaria, reglas").eq("user_id",userId));
  return (data??[]) as Suscripcion[];
}
async function yaAvisada(supabase:ReturnType<typeof supabaseAdmin>,userId:string,sub:Suscripcion,regla:string,fecha:string){
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(sub.endpoint))),b=>b.toString(16).padStart(2,"0")).join("");
  for(const key of [regla,`aparato:${hash}:${regla}`]){
    const {count}=await leer(supabase.from("notificaciones_enviadas").select("*",{count:"exact",head:true}).eq("user_id",userId).eq("regla",key).eq("fecha",fecha));
    if((count??0)>0)return true;
  }
  return false;
}

async function snapshotDe(
  supabase: ReturnType<typeof supabaseAdmin>,
  userId: string,
) {
  const { data } = await leer(supabase
    .from("ritmo_snapshot")
    .select("snapshot, anterior")
    .eq("user_id", userId)
    .maybeSingle());
  return data;
}

Deno.serve(async (req) => {
  try {
    return await atender(req);
  } catch {
    // Un fallo de la base no es «nada que avisar»: que quede como error.
    return responderJson({ enviadas: 0, error: "base-sin-respuesta" }, 500);
  }
});

async function atender(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CABECERAS_CORS });
  }
  if (req.method !== "POST") {
    return new Response("solo POST", { status: 405, headers: CABECERAS_CORS });
  }
  const { modo, user_id: userId, endpoint: targetEndpoint } = await req.json().catch(() => ({}));
  const quien = llamante(req);
  const esServicio = quien.role === "service_role";

  const vapid = configurarVapid();
  if (!vapid.ok) {
    return responderJson(
      {
        error: vapid.error,
        faltan: "faltan" in vapid ? vapid.faltan : undefined,
        detalle: "detalle" in vapid ? vapid.detalle : undefined,
        enviadas: 0,
      },
      vapid.error === "faltan-secretos-vapid" ? 503 : 500,
    );
  }
  const supabase = supabaseAdmin();

  if (modo === "cruces" || modo === "prueba" || modo === "prueba-aparato") {
    if (!userId || (!esServicio && quien.sub !== userId)) {
      return responderJson({ error: "no-autorizado" }, 403);
    }
    if (modo === "prueba" || modo === "prueba-aparato") {
      if (modo === "prueba-aparato" && (typeof targetEndpoint !== "string" || !targetEndpoint || targetEndpoint.length > 4096)) {
        return responderJson({ enviadas: 0, error: "sin-suscripcion" }, 400);
      }
      // Scope to the authenticated owner in either mode. The new mode
      // filters to an existing subscription, never an arbitrary endpoint.
      const query = supabase.from("push_subscriptions")
        .select("id, endpoint, p256dh, auth, zona_horaria, reglas")
        .eq("user_id", userId);
      const { data: subs } = await leer(modo === "prueba-aparato" ? query.eq("endpoint", targetEndpoint) : query);
      if (!subs?.length) return responderJson({ enviadas: 0, error: "sin-suscripcion" });
      const { fecha } = horaYFechaEnZona(subs[0].zona_horaria || "America/New_York");
      // La prueba ignora reglas y anti-spam: es un toque explícito del dueño.
      let enviadas = 0;
      let ultimoRechazo: number | null = null;
      for (const sub of subs as Suscripcion[]) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({
              title: "Panel · prueba",
              body: "Si lees esto, este aparato recibió el aviso de prueba.",
              tag: `ritmo-${fecha}-prueba`,
              url: "./#hoy",
              regla: "prueba",
            }),
          );
          enviadas += 1;
        } catch (error) {
          const status = (error as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await supabase.from("push_subscriptions").delete().eq("id", sub.id);
          } else if (status) {
            ultimoRechazo = status;
          }
        }
      }
      // Si ningún aparato aceptó, se dice: 401/403 del servicio push suele
      // ser que el par de secretos no es el de la suscripción.
      if (!enviadas) {
        return responderJson({ enviadas, error: "envio-rechazado", status: ultimoRechazo });
      }
      return responderJson({ enviadas });
    }
    const fila = await snapshotDe(supabase, userId);
    if (!fila?.snapshot) return responderJson({ enviadas: 0 });
    let enviadas=0, fallos=0;
    const candidatas=reglasQueCruzan(fila.anterior,fila.snapshot);
    for(const sub of await subsDe(supabase,userId)){
      try{
        const {fecha,hora,segundoDeHora,zonaValida}=horaYFechaEnZona(sub.zona_horaria||"America/New_York");
        if(!zonaValida){fallos++;continue;}
        // A stale snapshot from a different device-local date cannot prove a
        // current-day threshold. Monthly overrun remains eligible via cron.
        if(fila.snapshot.fecha!==fecha)continue;
        const resultado=await evaluar(supabase,userId,sub,candidatas,fecha,hora,segundoDeHora);
        enviadas+=resultado.enviadas;fallos+=resultado.fallos;
      }catch{fallos++;}
    }
    if(fallos)return responderJson({enviadas,fallos,error:"base-sin-respuesta"},500);
    return responderJson({ enviadas });
  }

  if (modo === "reloj") {
    if (!esServicio) return responderJson({ error: "no-autorizado" }, 403);
    const { data: filas } = await leer(supabase
      .from("ritmo_snapshot")
      .select("user_id, snapshot"));
    let enviadas = 0;
    let fallos = 0;
    for (const fila of filas ?? []) {
      try {
        for(const sub of await subsDe(supabase,fila.user_id)){
          try{
            const {fecha,hora,segundoDeHora,zonaValida}=horaYFechaEnZona(sub.zona_horaria||"America/New_York");
            if(!zonaValida){fallos++;continue;}
            const candidatas=[];
            const horaManana=horaMananaAparato(sub.reglas);
            if(hora>=horaManana&&hora<=horaManana+2){
              const manana=reglaManana(fila.snapshot,fecha);
              if(manana&&(hora===horaManana||fila.snapshot.fecha!==fecha))candidatas.push(manana);
            }
            // Debt notices keep their original independent 8–10 local window.
            if(hora>=8&&hora<=10){
              const deuda=reglaDeudaVence(fila.snapshot,fecha);
              if(deuda)candidatas.push(deuda);
            }
            const horaCierre=horaCierreAparato(sub.reglas,fila.snapshot?.cierrePorDia,fecha);
            const cierre=horaCierre===hora?reglaCierre(fila.snapshot,fecha):null;
            if(cierre)candidatas.push(cierre);
            if(hora>=7){
              const exceso=reglaMesExcesoPendiente(fila.snapshot,fecha);
              if(exceso&&!(exceso.deAyer&&await yaAvisada(supabase,fila.user_id,sub,exceso.regla,fila.snapshot.fecha)))candidatas.push(exceso);
            }
            const resultado=await evaluar(supabase,fila.user_id,sub,candidatas,fecha,hora,segundoDeHora,Boolean(cierre&&hora>=22));
            enviadas+=resultado.enviadas;fallos+=resultado.fallos;
          }catch{fallos++;}
        }
      } catch {
        fallos += 1; // que una persona falle no deja sin aviso a las demás
      }
    }
    if (fallos) return responderJson({ enviadas, fallos, error: "base-sin-respuesta" }, 500);
    return responderJson({ enviadas });
  }

  return responderJson({ error: "modo-desconocido" }, 400);
}
