import { cpSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync } from "node:fs"
import { resolve, join, basename } from "node:path"
import { spawnSync } from "node:child_process"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!url?.match(/^https:\/\/[a-z0-9]+\.supabase\.co$/) || !key?.startsWith("sb_publishable_")) throw Error("Provide Supabase URL and publishable key")
mkdirSync("build", {recursive:true})
const dir = mkdtempSync(resolve("build/cf-"))
console.log(dir)
for (const name of ["app","lib","components","public","package.json","postcss.config.mjs","tsconfig.json","tailwind.config.ts"]) {
  cpSync(name, join(dir,name), {recursive:true,filter:p=>resolve(p)!==resolve("app/obs")})
}
const put = (path, data)=>writeFileSync(join(dir,path),data)
put("next.config.mjs", 'export default {output:"export",images:{unoptimized:true},experimental:{cpus:4},poweredByHeader:false}')
const required = []
for(const table of ["teams","matches","players"]) {
  const columns = table==="matches"?"id,home_team,away_team":"id,name"
  const rows = []
  let total
  do {
    const res = await fetch(url+"/rest/v1/"+table+"?select="+columns+"&order=id&limit=500&offset="+rows.length,
      {headers:{apikey:key,Prefer:"count=exact"}})
    if(!res.ok) throw Error(table+" "+res.status)
    const count = Number(res.headers.get("content-range")?.split("/")[1])
    const page = await res.json()
    if(!Number.isSafeInteger(count)||!page.length||(total!==undefined && total!==count)) throw Error("Incomplete "+table)
    total=count
    rows.push(...page)
  } while(rows.length<total)
  const names = Object.fromEntries(rows.map(row=>[row.id,row.name ?? row.home_team+" — "+row.away_team]))
  if(Object.keys(names).length!==total || rows.some(r=>!Number.isSafeInteger(r.id)||r.id<=0)) throw Error("Invalid IDs")
  console.log(table,total)
  for(const id of Object.keys(names)) required.push(table+"/"+id+".html")
  const base="app/"+table+"/[id]/"
  put(base+"names.json", JSON.stringify(names))
  put(base+"page.tsx",readFileSync("cloudflare/page.txt","utf8"))
  put(base+"live.tsx",readFileSync("cloudflare/live.txt","utf8"))
}
const next=resolve("node_modules/next/dist/bin/next")
const result=spawnSync(process.execPath,[next,"build","--webpack"],{cwd:dir,stdio:"inherit",env:{...process.env,NEXT_PUBLIC_POSTER_STATIC_EXPORT:"1",NEXT_TELEMETRY_DISABLED:"1"}})
if(result.status!==0) throw Error("Static build failed")
const out=join(dir,"out")
for(const file of [...required,"index.html","auth/update-password.html","404.html"]) if(!existsSync(join(out,file))) throw Error("Missing "+file)
cpSync("node_modules/@supabase/supabase-js/dist/umd/supabase.js",join(out,"obs/sdk.js"))
cpSync("cloudflare/_headers",join(out,"_headers"))
const commit = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA
if (commit && /^[a-f0-9]{40}$/i.test(commit)) {
  writeFileSync(join(out,"release.json"),JSON.stringify({commit}))
}
const files=readdirSync(out,{recursive:true}).filter(p=>statSync(join(out,p)).isFile())
if(files.length>20000 || files.some(p=>statSync(join(out,p)).size>25*1024*1024 || /(^|[\\/])\.env|\.map$/.test(p))) throw Error("Review assets")
console.log("Verified",required.length,"details,",files.length,"files")
const config = {
  name:"ksliga",compatibility_date:"2026-06-01",compatibility_flags:["nodejs_compat"],
  main:"../../cloudflare/worker.js",assets:{directory:"./out",binding:"ASSETS",not_found_handling:"none"},
  vars:{NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:key},
  workers_dev:true
}
put("wrangler.json", JSON.stringify(config,null,2))
// A clean CI checkout has no previous build. Publish only the validated output above.
writeFileSync("build/wrangler.json", JSON.stringify({
  ...config,
  main:"../cloudflare/worker.js",
  assets:{...config.assets,directory:"./"+basename(dir)+"/out"}
},null,2))
writeFileSync("build/cloudflare-latest.txt",dir)
