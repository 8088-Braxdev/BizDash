import { supabase } from "./supabaseClient";
import { isMissingSchemaError } from "./utils";

// Best-effort activity entry. Never blocks or breaks the action the user did.
export async function logAudit(businessId, entry) {
  if (!businessId || !entry || !entry.action) return;
  try {
    const { error } = await supabase.from("audit_log").insert({
      business_id: businessId,
      actor_name: entry.actorName
        ? String(entry.actorName).slice(0, 120)
        : null,
      action: String(entry.action).slice(0, 80),
      entity: entry.entity ? String(entry.entity).slice(0, 80) : null,
      detail: entry.detail ? String(entry.detail).slice(0, 500) : null,
    });
    if (error && !isMissingSchemaError(error)) {
      console.error("Could not save activity entry", error);
    }
  } catch (error) {
    console.error("Could not save activity entry", error);
  }
}

// Remove activity entries that belong to a deleted person, debt or bill.
// Entries are matched by the detail text written when the action was logged.
export async function deleteAuditEntries(businessId, name) {
  if (!businessId || !name) return;
  const clean = String(name).trim();
  if (!clean) return;
  const escaped = clean.replace(/[\\%_]/g, (match) => "\\" + match);
  const patterns = [clean, escaped + " · %", escaped + " (%"];

  for (const pattern of patterns) {
    try {
      let query = supabase
        .from("audit_log")
        .delete()
        .eq("business_id", businessId);
      query =
        pattern === clean
          ? query.eq("detail", clean)
          : query.like("detail", pattern);
      const { error } = await query;
      if (error && !isMissingSchemaError(error)) {
        console.error("Could not delete activity entries", error);
      }
    } catch (error) {
      console.error("Could not delete activity entries", error);
    }
  }
}

export function actorNameFor(business) {
  return business?.owner_name || "Owner";
}
