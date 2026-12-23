-- Same RLS visibility as public match pages. One consistent read, even for large rosters.
create function public.lion_overlay(p_match_id integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with scores as (
    select id, player_name, team_name, greatest(coalesce(votes, 0), 0) as n
    from public.voting_candidates
    where match_id = p_match_id and is_hidden is not true
  ), totals as (
    select coalesce(sum(n), 0) as total from scores
  )
  select jsonb_build_object(
    'homeTeam', m.home_team, 'awayTeam', m.away_team, 'totalVotes', t.total,
    'phase', case
      when v.match_id is null then 'waiting'
      when not v.is_active or v.end_time <= now() then 'closed'
      when v.start_time > now() then 'scheduled'
      else 'live' end,
    'startIn', greatest(0, ceil(extract(epoch from (v.start_time - now())))),
    'leaders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'playerName', player_name, 'teamName', team_name, 'votes', n,
        'percent', coalesce(round(100.0 * n / nullif(t.total, 0)), 0)
      ) order by n desc, id)
      from (select * from scores order by n desc, id limit 3) ranked
    ), '[]'::jsonb)
  )
  from public.matches m cross join totals t
  left join public.match_votings v on v.match_id = m.id
  where m.id = p_match_id
$$;
revoke all on function public.lion_overlay(integer) from public;
grant execute on function public.lion_overlay(integer) to anon, authenticated;

-- Wake a stopped display if an organizer reopens the vote.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                    and schemaname = 'public' and tablename = 'match_votings') then
    alter publication supabase_realtime add table public.match_votings;
  end if;
end $$;
