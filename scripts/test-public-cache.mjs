import assert from "node:assert/strict"

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://isolated.supabase.co"
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_isolated_cache_test"
globalThis.window = { location: { href: "https://example.test/" } }
let calls = 0
let now = Date.now()
Date.now = () => now
globalThis.fetch = async (input, init) => {
  assert.equal(new URL(input).hostname, "isolated.supabase.co")
  const id = ++calls
  if (init.method !== "GET") return new Response(null, {status:204})
  if (input.includes("broken")) return Response.json({message:"bad"}, {status:400})
  return Response.json([{id}])
}
const { supabase, clearPublicReads } = await import("../lib/supabase.ts")
const query = (table="players",id=7) => supabase.from(table).select("id").eq("championship_id",id).throwOnError()
const [first, second] = await Promise.all([query(),query()])
assert.equal(calls,1)
first.data[0].id = 999
assert.equal(second.data[0].id,1)
assert.equal((await query()).data[0].id,1)
await query("players",8)
assert.equal(calls,2)
now += 61_000
await query()
assert.equal(calls,3)
clearPublicReads()
await query()
assert.equal(calls,4)
await supabase.from("players").update({goals:1}).eq("id",7)
await query()
assert.equal(calls,6)
for(const name of ["match_votings","voting_candidates","organizer_logs","user_analytics"]){
  const before = calls
  await query(name)
  await query(name)
  assert.equal(calls,before+2)
}
const before = calls
await query("players","broken").then(()=>assert.fail(),()=>{})
await query("players","broken").then(()=>assert.fail(),()=>{})
assert.equal(calls,before+2)
console.log("Public cache passed: concurrent reads, isolation, expiry, refresh, writes, excluded tables and failures")
process.exit(0)
