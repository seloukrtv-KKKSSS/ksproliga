import { readFile } from "node:fs/promises"
import path from "node:path"

// Loaded only by idle displays. Serve the pinned SDK from this origin, without a runtime function.
export const dynamic = "force-static"

export async function GET() {
  const script = await readFile(path.join(process.cwd(), "node_modules/@supabase/supabase-js/dist/umd/supabase.js"), "utf8")
  return new Response(script, { headers: { "Content-Type": "application/javascript", "Cache-Control": "public, max-age=86400" } })
}
