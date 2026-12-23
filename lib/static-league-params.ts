import { isSupabaseConfigured, supabase } from "./supabase"

// Bound build-time reads. Other IDs, including newly created ones, still use on-demand ISR.
export async function leagueParams(table: "matches" | "teams" | "players") {
  if (!isSupabaseConfigured || process.env.VERCEL_ENV !== "production") return []
  try {
    const query = supabase.from(table).select("id")
    if (table === "players") query.order("goals", { ascending: false, nullsFirst: false })
    if (table === "matches") query.order("date", { ascending: false, nullsFirst: false })
    const { data, error } = await query.order("id", { ascending: false }).limit(10)
    if (error) throw error
    return data.map(({ id }) => ({ id: String(id) }))
  } catch {
    console.warn("Using on-demand generation for", table)
    return []
  }
}
