// All requests use the current Supabase Auth session. Ownership is enforced by RLS.
export function panelRemote(db) {
  const table = () => db.from("panel_revisions");
  return {
    async insert(revision, model) {
      const { error } = await table().insert({ revision, model });
      if (error?.code === "23505") throw new Error("Otra sesión guardó primero. Pulsa Sincronizar y revisa el cambio antes de repetir la edición.");
      if (error) throw new Error("Guardado sin confirmar. Revisa la conexión y pulsa Sincronizar.");
    },
    async read(number) {
      let query = table().select("revision,model").order("revision", { ascending: false }).limit(1);
      if (number != null) query = query.eq("revision", number);
      const { data, error } = await query.maybeSingle();
      if (error) throw new Error("No se pudo cargar el panel. Revisa tu conexión o vuelve a entrar.");
      return data;
    },
    async list(limit = 10) {
      const { data, error } = await table().select("revision,saved_at").order("revision", {ascending:false}).limit(limit);
      if (error) throw new Error("No se pudo consultar el historial.");
      return data;
    }
  };
}
