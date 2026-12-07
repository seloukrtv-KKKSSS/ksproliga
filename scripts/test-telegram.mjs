import assert from "node:assert/strict"
import { readdir, readFile } from "node:fs/promises"
import { PGlite } from "@electric-sql/pglite"
import { defaults, formatPost, toTelegramHtml } from "../supabase/functions/telegram-publisher/format.ts"

const db = new PGlite()
const admin = "00000000-0000-0000-0000-000000000001"
const organizer = "00000000-0000-0000-0000-000000000002"
const unassigned = "00000000-0000-0000-0000-000000000003"
const channel = "-10012345"
const query = async (sql, params = []) => (await db.query(sql, params)).rows
const posts = (matchId) => query("select * from telegram_posts where match_id=$1 order by kind", [matchId])
const as = (actor) => query("select set_config('app.test_uid',$1,false)", [actor])
const settings = (id, token) => query("select telegram_save_channel($1,'KS LIGA',null,$2,'https://example.test/functions/v1/telegram-publisher',$3,$4)", [
  id, token, JSON.stringify(defaults), [organizer],
])

try {
  await db.exec([
    "create role anon; create role authenticated; create role service_role;",
    "create schema auth; create schema cron; create schema net; create schema vault;",
    "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.test_uid',true),'')::uuid $$;",
    "create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;",
    "create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language sql as $$select 1::bigint$$;",
    "create table vault.decrypted_secrets(id uuid default gen_random_uuid(), decrypted_secret text);",
    "create function vault.create_secret(text) returns uuid language sql as $$insert into vault.decrypted_secrets(decrypted_secret) values ($1) returning id$$;",
    "create function vault.update_secret(uuid,text) returns void language sql as $$update vault.decrypted_secrets set decrypted_secret = $2 where id = $1$$;",
    "create table organizer_profiles(user_id uuid primary key,is_active boolean,role text,championship_ids int[]);",
    "create table matches(id int primary key, championship_id int, date date, match_time time, home_team text default 'Карпати', away_team text default 'Сокіл', home_score int, away_score int, penalty_home int, penalty_away int, is_finished boolean default false, is_technical_defeat boolean, youtube_url text, round int default 8, cup_stage text);",
    "create table match_goals(id serial primary key, match_id int references matches, team_name text default 'Карпати', player_name text default 'Коваль', minute int, goal_type text);",
  ].join("\n"))
  const migration = await readFile(new URL("../supabase/migrations/20261201194142_telegram_channel_publications.sql", import.meta.url), "utf8")
  // The SQL extensions are stubbed so these checks never call Telegram or a hosted database.
  await db.exec(migration.replace(/^create extension .*;\r?\n/gm, ""))
  const migrations = new URL("../supabase/migrations/", import.meta.url)
  const deletionMigration = (await readdir(migrations)).find((name) => name.endsWith("_telegram_delete_publication.sql"))
  assert.ok(deletionMigration)
  await db.exec(await readFile(new URL(deletionMigration, migrations), "utf8"))
  await query("insert into organizer_profiles values ($1,true,'admin','{}'),($2,true,'organizer','{1}'),($3,true,'organizer','{1}')", [admin, organizer, unassigned])
  await settings(channel, "fake-token")
  assert.equal((await query("select telegram_bot_token($1) as token", [channel]))[0].token, "fake-token")

  await as(organizer)
  await query("insert into matches(id,championship_id,date,match_time) values(1,1,current_date+4,'18:00')")
  await query("update matches set home_score=1,away_score=0 where id=1")
  assert.equal((await posts(1)).length, 0)
  await query("update matches set is_finished=true where id=1")
  const [result] = await posts(1)
  assert.equal(result.kind, "result")
  await query("update matches set is_finished=true where id=1")
  assert.equal((await posts(1))[0].revision, result.revision, "repeat save does not enqueue a new revision")

  const [leased] = await query("select * from telegram_claim($1,1)", [channel])
  assert.equal(leased.id, result.id)
  assert.deepEqual(await query("select * from telegram_claim($1,1)", [channel]), [], "a concurrent worker cannot claim the same post")
  await query("update telegram_posts set message_id=100,delivered_revision=revision,lease=null where id=$1", [result.id])
  await query("insert into match_goals(match_id) values(1)")
  const [updated] = await posts(1)
  assert.equal(updated.id, result.id)
  assert.equal(updated.message_id, 100)
  assert.equal(Number(updated.revision), Number(result.revision) + 1)

  await query("select telegram_queue_manual($1,1,'result',$2,'Коротка примітка',null,false)", [channel, organizer])
  await query("update match_goals set minute=44 where match_id=1")
  assert.equal((await posts(1))[0].note, "Коротка примітка")
  await query("select telegram_queue_manual($1,1,'result',$2,'','Повністю ручний пост',false)", [channel, organizer])
  const [manual] = await posts(1)
  await query("update matches set home_score=2 where id=1")
  await query("insert into match_goals(match_id) values(1)")
  assert.equal((await posts(1))[0].revision, manual.revision, "full-text override is respected")

  await query("insert into matches(id,championship_id,date,match_time,youtube_url,telegram_announce_minutes) values(2,1,current_date+4,'18:00','https://youtu.be/abcd1234',120)")
  const [announcement] = await posts(2)
  assert.equal(announcement.kind, "announcement")
  const expected = await query("select ((date + match_time) at time zone 'Europe/Kyiv') - interval '2 hours' as due from matches where id=2")
  assert.equal(announcement.due_at.toISOString(), expected[0].due.toISOString())
  await query("update matches set match_time='19:00' where id=2")
  assert.equal((await posts(2))[0].due_at.getTime() - announcement.due_at.getTime(), 3600000)
  await query("update matches set youtube_url=null where id=2")
  const [canceled] = await posts(2)
  assert.equal(canceled.revision, canceled.delivered_revision)
  await query("insert into matches(id,championship_id,date,match_time,telegram_announce_minutes) values(3,1,current_date+4,'18:00',120)")
  assert.equal((await posts(3)).length, 0, "an announcement requires a livestream")

  await as(unassigned)
  await query("update matches set is_finished=true,home_score=0,away_score=0 where id=3")
  assert.deepEqual(await posts(3), [], "organizer needs a channel grant")
  await as(admin)
  await query("insert into matches(id,championship_id,date,is_finished,home_score,away_score) values(4,1,current_date,true,0,0)")
  assert.deepEqual(await posts(4), [], "inserting an already completed match does not publish")
  await query("insert into matches(id,championship_id,date) values(5,1,current_date)")
  await query("update matches set is_finished=true,is_technical_defeat=true where id=5")
  assert.deepEqual(await posts(5), [], "technical defeat does not stand in for the finish checkbox")
  await as(organizer)
  await query("insert into matches(id,championship_id,date) values(6,2,current_date)")
  await query("update matches set is_finished=true,home_score=0,away_score=0 where id=6")
  assert.deepEqual(await posts(6), [], "channel permission does not override tournament scope")

  await as(admin)
  await query("insert into matches(id,championship_id,date) values(7,1,current_date)")
  await query("update matches set is_finished=true,home_score=1,away_score=0 where id=7")
  const [inFlight] = await query("select * from telegram_claim($1,7)", [channel])
  await query("update telegram_posts set sending_new=true,leased_at=now()-interval '4 minutes' where id=$1", [inFlight.id])
  assert.deepEqual(await query("select * from telegram_claim($1,7)", [channel]), [])
  assert.equal((await posts(7))[0].blocked, true)
  await assert.rejects(() => query("select telegram_queue_manual($1,7,'result',$2,'',null,false)", [channel, admin]), /перевірте канал/i)

  await query("update telegram_posts set custom_text=null, deleted_at=now(), blocked=true where id=$1", [result.id])
  await query("update matches set home_score=3 where id=1")
  await query("insert into match_goals(match_id) values(1)")
  assert.deepEqual(await query("select * from telegram_claim($1,1)", [channel]), [], "automated edits cannot revive deleted posts")
  await assert.rejects(() => query("select telegram_queue_manual($1,1,'result',$2,'',null,true)", [channel, admin]), /допис видалено/i)
  await assert.rejects(() => query("update telegram_posts set blocked=false where id=$1", [result.id]), /telegram_deleted_posts_blocked/)

  await settings("-10023456", "fake-token-two")
  assert.deepEqual(await query("select id from telegram_channels where enabled"), [{ id: "-10023456" }])
  await db.exec("set role authenticated")
  await assert.rejects(() => query("select * from telegram_posts"), /permission denied/)
  await assert.rejects(() => query("select telegram_bot_token($1)", [channel]), /permission denied/)
  await db.exec("reset role")

  const match = {
    id: 1, championship_id: 1, date: "2026-12-01", match_time: "18:00:00", home_team: "Карпати & Ко", away_team: "Сокіл",
    home_score: 2, away_score: 0, penalty_home: null, penalty_away: null, is_finished: true, is_technical_defeat: false,
    cup_stage: null, round: 8, youtube_url: null, telegram_announce_minutes: null,
  }
  const text = formatPost("result", match, [
    { id: 1, team_name: match.home_team, player_name: "Коваль", minute: null, goal_type: null },
    { id: 2, team_name: match.away_team, player_name: "<Бойко>", minute: 44, goal_type: "own_goal" },
  ], "KS LIGA", defaults.result_template, "Примітка", null)
  assert.match(text, /Коваль; <Бойко> \(авт\.\) 44′/)
  assert.equal(formatPost("result", { ...match, date: null, match_time: "00:00:00" }, [], "KS LIGA", "{kickoff}", "", null), "Дата уточнюється · Час уточнюється")
  assert.match(text, /\n\nПримітка$/)
  assert.match(toTelegramHtml(text), /<b>Карпати &amp; Ко 2:0 Сокіл<\/b>/)
  assert.ok(toTelegramHtml(text).includes("&lt;Бойко&gt;"))
  await query("select telegram_private.dispatch()")
  console.log("Telegram scheduling, final result transitions, channel permissions, and formatting passed.")
} finally {
  await db.close()
}
