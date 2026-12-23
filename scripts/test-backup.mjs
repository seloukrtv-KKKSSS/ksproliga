import { PGlite } from "@electric-sql/pglite"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
const sql=readFileSync(new URL("../supabase/migrations/20261223075953_ksliga_daily_application_backup.sql",import.meta.url),"utf8").split("select cron.schedule")[0]
const db=new PGlite()
const tables=[...sql.matchAll(/from public\.([a-z_]+) t/g)].map(m=>m[1])
assert.equal(new Set(tables).size,18)
await db.exec("create role anon;create role authenticated;create role service_role;")
for(const table of tables){
  await db.exec("create table public."+table+" (id int primary key, name text, worker_key text); insert into public."+table+" values (1,'Гравець','test')")
}
await db.exec(sql)
for(let i=0;i<9;i++){
  // Simulate daily runs even when PGlite executes two captures in one millisecond.
  await db.exec("select ksliga_backup.capture()")
  await db.query("update ksliga_backup.snapshots set saved_at = current_date - $1::int where saved_at = (select max(saved_at) from ksliga_backup.snapshots)",[9-i])
}
const {rows}=await db.query("select * from ksliga_backup.snapshots")
assert.equal(rows.length,7*18)
assert.equal(rows.find(r=>r.source_table==='telegram_channels').records[0].worker_key,undefined)
await db.exec("truncate public.players; insert into public.players select * from jsonb_populate_recordset(null::public.players,(select records from ksliga_backup.snapshots where source_table='players' order by saved_at desc limit 1))")
assert.equal((await db.query("select name from public.players")).rows[0].name,"Гравець")
await db.exec("set role anon")
await assert.rejects(db.exec("select * from ksliga_backup.snapshots"),/permission denied/)
await db.close()
console.log("Isolated restore, retention, redaction and anonymous denial passed")
