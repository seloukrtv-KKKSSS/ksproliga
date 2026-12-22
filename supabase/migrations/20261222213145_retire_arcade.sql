drop function if exists public.submit_game_score(text, text, integer);
drop table if exists public.game_scores;

delete from public.user_analytics where active_tab = 'games';

alter table public.tournament_sponsors
  drop constraint tournament_sponsors_placements_check,
  add constraint tournament_sponsors_placements_check
  check (placements <@ array['overview','table','cup','calendar','results','scorers','lion','shop','match','team','player','posters']::text[]);
