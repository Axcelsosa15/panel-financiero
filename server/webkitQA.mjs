/**
 * Lo que las pruebas necesitan para correr con WebKit (QA_ENGINE=webkit).
 *
 * En WebKit, context.route no intercepta el permiso previo (CORS) de las llamadas
 * a Supabase: la consulta sale a internet, el proyecto inventado no existe y nadie
 * entra a su cuenta. Aquí fetch habla directo con el mismo Supabase falso.
 */
export const usaWebKit = process.env.QA_ENGINE === "webkit";

/** `atender` es el mismo manejador que se le da a context.route. */
export async function puenteSupabase(context, origen, atender) {
  await context.exposeBinding("__supabaseQA", async ({ frame }, q) => {
    let respuesta = null;
    await atender({
      request: () => ({ url: () => q.url, method: () => q.method, headers: () => q.headers, postData: () => q.body, frame: () => frame }),
      fulfill: async (r) => { respuesta = r; },
      abort: async () => {},
    });
    return respuesta;
  });
  await context.addInitScript((origen) => {
    const deVerdad = window.fetch.bind(window);
    window.fetch = async (entrada, opciones) => {
      const peticion = new Request(entrada, opciones);
      if (new URL(peticion.url).origin !== origen) return deVerdad(entrada, opciones);
      const r = await window.__supabaseQA({ url: peticion.url, method: peticion.method, headers: Object.fromEntries(peticion.headers), body: (await peticion.text()) || null });
      if (!r) throw new TypeError("Load failed");
      return new Response(r.body || null, { status: r.status, headers: r.headers });
    };
  }, origen);
}
