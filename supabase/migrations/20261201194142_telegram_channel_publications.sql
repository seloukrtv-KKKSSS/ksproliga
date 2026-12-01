create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists supabase_vault with schema vault;

alter table public.matches
  add column telegram_announce_minutes integer check (telegram_announce_minutes > 0);

create table public.telegram_channels (
  id text primary key,
  title text not null,
  username text,
  bot_secret_id uuid not null,
  enabled boolean not null default false,
  results_enabled boolean not null default true,
  announcements_enabled boolean not null default true,
  result_template text not null default E'🏁 **ФІНАЛ · {competition}**\n**{home} {score} {away}**\n{penalties}\n{goals}',
  announcement_template text not null default E'📺 **ПРЯМА ТРАНСЛЯЦІЯ · {competition}**\n**{home} — {away}**\n🗓 {kickoff}',
  match_button text not null default 'Деталі матчу',
  stream_button text not null default 'Дивитися трансляцію',
  silent boolean not null default false,
  worker_url text not null,
  worker_key uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

create unique index telegram_one_enabled_channel on public.telegram_channels (enabled) where enabled;

create table public.telegram_channel_organizers (
  channel_id text not null references public.telegram_channels on delete cascade,
  user_id uuid not null references public.organizer_profiles(user_id) on delete cascade,
  primary key (channel_id, user_id)
);

create table public.telegram_posts (
  id bigint generated always as identity primary key,
  channel_id text not null references public.telegram_channels,
  match_id integer references public.matches on delete set null,
  kind text not null check (kind in ('result', 'announcement')),
  due_at timestamptz not null default now(),
  revision bigint not null default 1,
  delivered_revision bigint not null default 0,
  lease uuid,
  leased_at timestamptz,
  sending_new boolean not null default false,
  message_id bigint,
  published_at timestamptz,
  attempts integer not null default 0,
  blocked boolean not null default false,
  error text,
  note text not null default '',
  custom_text text,
  author_id uuid references public.organizer_profiles(user_id) on delete set null,
  unique (channel_id, match_id, kind)
);

create index telegram_posts_due on public.telegram_posts (channel_id, due_at, id)
  where revision > delivered_revision and not blocked and match_id is not null;
create index telegram_posts_match on public.telegram_posts (match_id);
create index telegram_posts_author on public.telegram_posts (author_id) where author_id is not null;

alter table public.telegram_channels enable row level security;
alter table public.telegram_channel_organizers enable row level security;
alter table public.telegram_posts enable row level security;
revoke all on public.telegram_channels, public.telegram_channel_organizers, public.telegram_posts from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_channels, public.telegram_channel_organizers, public.telegram_posts to service_role;
grant usage, select on sequence public.telegram_posts_id_seq to service_role;

create schema if not exists telegram_private;
revoke all on schema telegram_private from public, anon, authenticated;

create function telegram_private.can_publish(actor uuid, channel text, championship bigint)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.organizer_profiles p
    where p.user_id = actor and p.is_active
      and (p.role = 'admin' or (
        championship = any(p.championship_ids)
        and exists (
          select 1 from public.telegram_channel_organizers g
          where g.channel_id = channel and g.user_id = actor
        )
      ))
  );
$$;

create function telegram_private.on_match_saved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  channel public.telegram_channels;
  kickoff timestamptz;
  actor uuid := auth.uid();
begin
  select * into channel from public.telegram_channels where enabled;
  if not found or not telegram_private.can_publish(actor, channel.id, new.championship_id) then return new; end if;

  if channel.results_enabled and tg_op = 'UPDATE' then
    if new.is_finished and not coalesce(new.is_technical_defeat, false) then
      if not coalesce(old.is_finished, false) then
        insert into public.telegram_posts (channel_id, match_id, kind, author_id)
        values (channel.id, new.id, 'result', actor)
        on conflict (channel_id, match_id, kind) do update
        set revision = telegram_posts.revision + 1, due_at = now(), author_id = excluded.author_id
        where telegram_posts.custom_text is null;
      elsif row(old.home_score, old.away_score, old.penalty_home, old.penalty_away, old.home_team, old.away_team, old.round, old.cup_stage, old.is_finished)
         is distinct from row(new.home_score, new.away_score, new.penalty_home, new.penalty_away, new.home_team, new.away_team, new.round, new.cup_stage, new.is_finished) then
        update public.telegram_posts
        set revision = revision + 1, due_at = now(), author_id = actor
        where channel_id = channel.id and match_id = new.id and kind = 'result' and custom_text is null;
      end if;
    elsif coalesce(old.is_finished, false) then
      update public.telegram_posts set delivered_revision = revision
      where channel_id = channel.id and match_id = new.id and kind = 'result';
    end if;
  end if;

  if channel.announcements_enabled then
    if tg_op = 'UPDATE' then
      if row(old.date, old.match_time, old.youtube_url, old.telegram_announce_minutes, old.home_team, old.away_team, old.round, old.cup_stage, old.is_finished)
          is not distinct from row(new.date, new.match_time, new.youtube_url, new.telegram_announce_minutes, new.home_team, new.away_team, new.round, new.cup_stage, new.is_finished) then
        return new;
      end if;
    end if;
    if new.match_time is not null and nullif(new.match_time::text, '') is not null then
      kickoff := (new.date::date + new.match_time::time) at time zone 'Europe/Kyiv';
    end if;
    if not coalesce(new.is_finished, false) and kickoff > now() and nullif(new.youtube_url, '') is not null
       and new.telegram_announce_minutes is not null then
      insert into public.telegram_posts (channel_id, match_id, kind, due_at, author_id)
      values (channel.id, new.id, 'announcement', greatest(now(), kickoff - make_interval(mins => new.telegram_announce_minutes)), actor)
      on conflict (channel_id, match_id, kind) do update
      set due_at = case when telegram_posts.message_id is null then excluded.due_at else now() end,
          revision = telegram_posts.revision + 1, author_id = excluded.author_id
      where telegram_posts.custom_text is null;
    else
      update public.telegram_posts set delivered_revision = revision
      where channel_id = channel.id and match_id = new.id and kind = 'announcement' and message_id is null;
    end if;
  end if;
  return new;
end;
$$;

create trigger telegram_match_saved
after insert or update on public.matches
for each row execute function telegram_private.on_match_saved();

create function telegram_private.on_goal_saved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  goal_match bigint := case when tg_op = 'DELETE' then old.match_id else new.match_id end;
  actor uuid := auth.uid();
begin
  update public.telegram_posts p
  set revision = revision + 1, due_at = now(), author_id = actor
  from public.matches m, public.telegram_channels c
  where m.id = goal_match and m.is_finished and not coalesce(m.is_technical_defeat, false)
    and p.match_id = m.id and p.channel_id = c.id and c.enabled and c.results_enabled
    and p.kind = 'result' and p.custom_text is null
    and telegram_private.can_publish(actor, c.id, m.championship_id);
  return null;
end;
$$;

create trigger telegram_goal_saved
after insert or update or delete on public.match_goals
for each row execute function telegram_private.on_goal_saved();

create function public.telegram_claim(p_channel text, p_match bigint default null)
returns setof public.telegram_posts language plpgsql set search_path = '' as $$
begin
  -- A timed-out first send may have reached Telegram. Require review before another send.
  update public.telegram_posts
  set blocked = true, lease = null, leased_at = null, error = 'Відправлення не підтверджено. Перевірте канал перед повтором.'
  where channel_id = p_channel and leased_at < now() - interval '3 minutes' and sending_new and lease is not null;

  return query
    with ready as (
      select p.id from public.telegram_posts p
      join public.telegram_channels c on c.id = p.channel_id and c.enabled
      where p.channel_id = p_channel and p.match_id is not null
        and (p_match is null or p.match_id = p_match)
        and p.revision > p.delivered_revision and not p.blocked and p.due_at <= now()
        and (p.lease is null or p.leased_at < now() - interval '3 minutes')
        and case p.kind when 'result' then c.results_enabled else c.announcements_enabled end
      order by p.due_at, p.id limit 5 for update of p skip locked
    )
    update public.telegram_posts p
    set lease = gen_random_uuid(), leased_at = now(), sending_new = false
    from ready where p.id = ready.id returning p.*;
end;
$$;

create function public.telegram_queue_manual(p_channel text, p_match bigint, p_kind text, p_actor uuid, p_note text, p_text text, p_retry boolean)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.telegram_posts (channel_id, match_id, kind, author_id, note, custom_text)
  values (p_channel, p_match, p_kind, p_actor, p_note, p_text)
  on conflict (channel_id, match_id, kind) do update
  set revision = telegram_posts.revision + 1, due_at = now(), author_id = excluded.author_id,
      note = excluded.note, custom_text = excluded.custom_text, attempts = 0, error = null, blocked = false
  where not telegram_posts.blocked or p_retry;
  if not found then raise exception 'Спочатку перевірте канал і підтвердьте повторну спробу.'; end if;
end;
$$;

create function public.telegram_save_channel(
  p_id text, p_title text, p_username text, p_token text, p_worker_url text, p_settings jsonb, p_organizers uuid[]
) returns void language plpgsql security definer set search_path = '' as $$
declare
  secret_id uuid;
begin
  lock table public.telegram_channels in share row exclusive mode;
  select bot_secret_id into secret_id from public.telegram_channels where id = p_id;
  if secret_id is null then
    secret_id := vault.create_secret(p_token);
  elsif p_token is not null then
    perform vault.update_secret(secret_id, p_token);
  end if;
  update public.telegram_channels set enabled = false where id <> p_id and enabled;
  insert into public.telegram_channels (
    id, title, username, bot_secret_id, worker_url, enabled, results_enabled, announcements_enabled,
    result_template, announcement_template, match_button, stream_button, silent
  ) values (
    p_id, p_title, p_username, secret_id, p_worker_url, (p_settings->>'enabled')::boolean,
    (p_settings->>'results_enabled')::boolean, (p_settings->>'announcements_enabled')::boolean,
    p_settings->>'result_template', p_settings->>'announcement_template',
    p_settings->>'match_button', p_settings->>'stream_button', (p_settings->>'silent')::boolean
  )
  on conflict (id) do update set title = excluded.title, username = excluded.username,
    worker_url = excluded.worker_url, enabled = excluded.enabled, results_enabled = excluded.results_enabled,
    announcements_enabled = excluded.announcements_enabled, result_template = excluded.result_template,
    announcement_template = excluded.announcement_template, match_button = excluded.match_button,
    stream_button = excluded.stream_button, silent = excluded.silent, updated_at = now();
  delete from public.telegram_channel_organizers where channel_id = p_id;
  insert into public.telegram_channel_organizers (channel_id, user_id)
  select p_id, p.user_id from public.organizer_profiles p
  where p.user_id = any(p_organizers) and p.role = 'organizer' and p.is_active;
end;
$$;

create function public.telegram_bot_token(p_channel text)
returns text language sql stable security definer set search_path = '' as $$
  select v.decrypted_secret from public.telegram_channels c
  join vault.decrypted_secrets v on v.id = c.bot_secret_id where c.id = p_channel;
$$;

revoke all on function public.telegram_claim(text, bigint),
  public.telegram_queue_manual(text, bigint, text, uuid, text, text, boolean),
  public.telegram_save_channel(text, text, text, text, text, jsonb, uuid[]),
  public.telegram_bot_token(text) from public, anon, authenticated;
grant execute on function public.telegram_claim(text, bigint),
  public.telegram_queue_manual(text, bigint, text, uuid, text, text, boolean),
  public.telegram_save_channel(text, text, text, text, text, jsonb, uuid[]),
  public.telegram_bot_token(text) to service_role;

create function telegram_private.dispatch()
returns void language sql set search_path = '' as $$
  select net.http_post(
    url := c.worker_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-telegram-worker', c.worker_key),
    body := jsonb_build_object('action', 'worker'),
    timeout_milliseconds := 55000
  )
  from public.telegram_channels c
  where c.enabled and exists (
    select 1 from public.telegram_posts p where p.channel_id = c.id and p.match_id is not null
      and p.revision > p.delivered_revision and not p.blocked and p.due_at <= now()
      and (p.lease is null or p.leased_at < now() - interval '3 minutes')
      and case p.kind when 'result' then c.results_enabled else c.announcements_enabled end
  );
$$;

select cron.schedule('ksliga-telegram-publications', '* * * * *', 'select telegram_private.dispatch()');
