/**
 * Cloud API contract. The RPC derives ownership from auth.uid(); ownerId is
 * an additional account-switch guard. Only an explicitly absent RPC permits
 * legacy writes while the additive DB migration has not been deployed.
 */
function isExpectedRevision(revision, expected) {
  const n = typeof revision === "number" ? revision
    : typeof revision === "string" && /^(?:0|[1-9][0-9]*)$/.test(revision) ? Number(revision) : NaN;
  return Number.isSafeInteger(n) && n >= 0 && n === expected;
}

export async function commitPanelModel(supabase, ownerId, model, expectedRev, device) {
  const { data, error } = await supabase.rpc("panel_commit", {
    p_owner_id: ownerId, p_expected_rev: expectedRev, p_model: model, p_device: device,
  });
  if (!error) {
    if (typeof data?.applied !== "boolean" ||
        (data.applied && !isExpectedRevision(data.revision, expectedRev + 1))) {
      throw new Error("Respuesta inválida del backend; no se confirmó el guardado.");
    }
    return data.applied;
  }
  // Do not bypass integrity, permissions, transport errors or ambiguous writes.
  if (error.code !== "PGRST202") throw error;
  if (expectedRev === 0) {
    const { error: legacyError } = await supabase.from("panel_state").insert({
      user_id: ownerId, model, rev: 1, device,
    });
    if (legacyError?.code === "23505") return false;
    if (legacyError) throw legacyError;
    return true;
  }
  const { data: legacyData, error: legacyError } = await supabase.from("panel_state")
    .update({ model, rev: expectedRev + 1, device })
    .eq("user_id", ownerId).eq("rev", expectedRev).select("rev");
  if (legacyError) throw legacyError;
  // Zero rows means the expected revision has already changed. Anything
  // other than one row with exactly the new revision is an ambiguous reply,
  // not a confirmed save and not permission to retry blindly.
  if (Array.isArray(legacyData) && legacyData.length === 0) return false;
  if (!Array.isArray(legacyData) || legacyData.length !== 1 ||
      !isExpectedRevision(legacyData[0]?.rev, expectedRev + 1)) {
    throw new Error("Respuesta inválida del backend; no se confirmó el guardado.");
  }
  return true;
}

/** Read-only metadata; the same identity and RLS as the regular sync. */
export async function listPanelChanges(supabase, ownerId, limit = 50) {
  const n = Number.isInteger(limit) ? Math.min(200, Math.max(1, limit)) : 50;
  const { data, error } = await supabase.from("panel_change_log")
    .select("revision,previous_revision,saved_at,device,operation,changed_keys")
    .eq("owner_id", ownerId).order("revision", { ascending: false }).limit(n);
  if (error) throw error;
  return data || [];
}

export async function listPanelSnapshots(supabase, ownerId) {
  const { data, error } = await supabase.from("panel_revisions")
    .select("revision,saved_at").eq("owner_id", ownerId)
    .order("revision", { ascending: false }).limit(60);
  if (error) throw error;
  return data || [];
}

/**
 * One stored version of the household (the server keeps the last 20 and one per
 * day for 30 days). Null when it is no longer there.
 */
export async function readPanelRevision(supabase, ownerId, revision) {
  const { data, error } = await supabase.from("panel_revisions")
    .select("model").eq("owner_id", ownerId).eq("revision", revision).maybeSingle();
  if (error) throw error;
  return data?.model ?? null;
}

/**
 * Deliberate restore only. A future UI must check for unsynced local edits,
 * obtain confirmation, then pull/apply the restored revision without merging
 * the old local model back over it. No automatic fallback to a direct write.
 */
export async function restorePanelRevision(supabase, ownerId, expectedRev, sourceRev, device) {
  const { data, error } = await supabase.rpc("panel_restore_revision", {
    p_owner_id: ownerId, p_expected_rev: expectedRev, p_source_rev: sourceRev, p_device: device,
  });
  if (error) throw error;
  if (typeof data?.applied !== "boolean" ||
      (data.applied && !isExpectedRevision(data.revision, expectedRev + 1))) {
    throw new Error("Respuesta inválida al restaurar.");
  }
  return data;
}

/** Server reads for future financial screens; RLS still checks every row. */
export async function listPanelRecords(supabase, ownerId, collection, offset = 0, limit = 100) {
  const start = Number.isSafeInteger(offset) && offset >= 0 ? offset : 0;
  const size = Number.isInteger(limit) ? Math.min(500, Math.max(1, limit)) : 100;
  const { data, error } = await supabase.from("panel_records")
    .select("revision,record_id,position,data")
    .eq("user_id", ownerId).eq("collection", collection)
    .order("position").range(start, start + size - 1);
  if (error) throw error;
  return data || [];
}
