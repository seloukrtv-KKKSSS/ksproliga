import assert from "node:assert/strict"
import { PGlite } from "@electric-sql/pglite"
import { readFile, readdir } from "node:fs/promises"

const dir = new URL("../supabase/migrations/", import.meta.url)
const file = (await readdir(dir)).find(name => name.endsWith("_optimize_public_lion_voting.sql"))
const db = new PGlite()
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create table matches(id integer primary key,home_team text,away_team text);
    create table match_votings(match_id int primary key,is_active boolean,start_time timestamptz,end_time timestamptz);
    create table voting_candidates(id int primary key,match_id int,player_name text,team_name text,votes int,is_hidden boolean);
    insert into matches values(1,'A','B'),(2,'C','D');
    insert into match_votings values(1,true,null,null);
    insert into voting_candidates values(1,1,'X','A',30,null),(2,1,'Y','B',30,false),(3,1,'Z','B',25,false),
      (4,1,'Q','A',15,false),(5,1,'Hidden','B',1000,true),(6,2,'Other','C',99,false);
    grant select on matches, match_votings, voting_candidates to anon;
  `)
  await db.exec(await readFile(new URL(file, dir), "utf8"))
  async function snapshot(id) {
    await db.exec("set role anon")
    const result = await db.query("select public.lion_overlay($1) as data", [id])
    await db.exec("reset role")
    return result.rows[0].data
  }
  assert.equal(await snapshot(99), null)
  assert.equal((await snapshot(2)).phase, "waiting")
  const live = await snapshot(1)
  assert.equal(live.phase, "live")
  assert.equal(live.totalVotes, 100)
  assert.deepEqual(live.leaders.map(r => [r.id, r.percent]), [[1,30],[2,30],[3,25]])
  await db.exec("update match_votings set end_time=now()-interval '1 minute'")
  assert.equal((await snapshot(1)).phase, "closed")
  await db.exec("update match_votings set end_time=null,start_time=now()+interval '1 hour'")
  assert.equal((await snapshot(1)).phase, "scheduled")
  await db.exec("update match_votings set is_active=false; update voting_candidates set votes=0")
  const closed = await snapshot(1)
  assert.equal(closed.phase, "closed")
  assert.equal(closed.leaders[0].percent, 0)
  console.log("Public voting RPC tests passed")
} finally {
  await db.close()
}
