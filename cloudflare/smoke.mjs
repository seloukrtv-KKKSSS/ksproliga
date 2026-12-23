import assert from "node:assert/strict"
const base=new URL(process.argv[2]||"http://127.0.0.1:8793")
let failures=0
for(const [path,status,content] of [
  ["/",200,/KS LIGA/i],["/auth/update-password",200,/html/i],
  ["/players/8",200,/html/i],["/matches/28",200,/html/i],["/teams/16",200,/html/i],
  ["/players/999999999",404,/^$|html/i],["/sw.js",200,/STATIC_CACHE/],
  ["/obs/sdk",200,/supabase/i],["/obs/lion-voting?matchId=28",200,/lion-voting.js/],
  ["/obs/lion-voting/data?matchId=invalid",400,/invalid-match-id/],
  ["/obs/lion-voting/data?matchId=28",200,/"totalVotes":/]
]) {
  try {
    const r=await fetch(new URL(path,base),{signal:AbortSignal.timeout(16000)})
    const body=await r.text()
    console.log(path,r.status,body.length)
    assert.equal(r.status,status)
    assert.ok(content.test(body))
    if(path==="/sw.js")assert.match(r.headers.get("cache-control")||"",/no-store/)
  } catch(e) {console.error(e.message);failures++}
}
process.exitCode=failures?1:0
