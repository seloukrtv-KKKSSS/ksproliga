-- Logical recovery points for the 18 application tables, never exposed via PostgREST.
create schema ksliga_backup;
revoke all on schema ksliga_backup from public, anon, authenticated, service_role;
create table ksliga_backup.snapshots (
  saved_at timestamptz not null default statement_timestamp(),
  source_table text not null,
  row_count bigint not null check (row_count >= 0),
  records jsonb not null,
  primary key (saved_at, source_table),
  check (jsonb_array_length(records) = row_count)
);
alter table ksliga_backup.snapshots enable row level security;
revoke all on ksliga_backup.snapshots from public, anon, authenticated, service_role;

create function ksliga_backup.capture() returns void
language plpgsql security invoker set search_path = pg_catalog, pg_temp as $capture$
declare
  captured integer;
begin
  if not pg_try_advisory_xact_lock(7523146601) then return; end if;
  -- A single statement gives all tables one MVCC snapshot.
  insert into ksliga_backup.snapshots(source_table, row_count, records)
  select 'championships', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.championships t
  union all
  select 'cup_fixtures', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.cup_fixtures t
  union all
  select 'cup_formats', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.cup_formats t
  union all
  select 'match_cards', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.match_cards t
  union all
  select 'match_goals', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.match_goals t
  union all
  select 'match_votings', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.match_votings t
  union all
  select 'matches', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.matches t
  union all
  select 'organizer_logs', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.organizer_logs t
  union all
  select 'organizer_profiles', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.organizer_profiles t
  union all
  select 'players', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.players t
  union all
  select 'products', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.products t
  union all
  select 'teams', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.teams t
  union all
  select 'telegram_channel_organizers', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.telegram_channel_organizers t
  union all
  select 'telegram_channels', count(*), coalesce(jsonb_agg(to_jsonb(t) - 'worker_key' - 'bot_secret_id' - 'worker_url'), '[]'::jsonb) from public.telegram_channels t
  union all
  select 'telegram_posts', count(*), coalesce(jsonb_agg(to_jsonb(t) - 'lease'), '[]'::jsonb) from public.telegram_posts t
  union all
  select 'tournament_sponsors', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.tournament_sponsors t
  union all
  select 'user_analytics', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.user_analytics t
  union all
  select 'voting_candidates', count(*), coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.voting_candidates t;
  get diagnostics captured = row_count;
  if captured <> 18 or (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p')) <> 18 then
    raise exception 'KS Liga backup table list needs review';
  end if;
  -- Retain seven successful points. Failure rolls back pruning too.
  delete from ksliga_backup.snapshots where saved_at < (
    select distinct saved_at from ksliga_backup.snapshots order by saved_at desc offset 6 limit 1
  );
end
$capture$;
revoke all on function ksliga_backup.capture() from public, anon, authenticated, service_role;

select cron.schedule('ksliga-daily-application-backup','10 2 * * *','select ksliga_backup.capture()');
