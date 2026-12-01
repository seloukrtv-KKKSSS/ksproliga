alter table public.telegram_posts
  add column deleted_at timestamptz,
  add constraint telegram_deleted_posts_blocked check (deleted_at is null or blocked);

create or replace function public.telegram_queue_manual(p_channel text, p_match bigint, p_kind text, p_actor uuid, p_note text, p_text text, p_retry boolean)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.telegram_posts (channel_id, match_id, kind, author_id, note, custom_text)
  values (p_channel, p_match, p_kind, p_actor, p_note, p_text)
  on conflict (channel_id, match_id, kind) do update
  set revision = telegram_posts.revision + 1, due_at = now(), author_id = excluded.author_id,
      note = excluded.note, custom_text = excluded.custom_text, attempts = 0, error = null, blocked = false
  where telegram_posts.deleted_at is null
    and (not telegram_posts.blocked or (p_retry and telegram_posts.lease is null));
  if found then return; end if;

  if exists (
    select 1 from public.telegram_posts
    where channel_id = p_channel and match_id = p_match and kind = p_kind and deleted_at is not null
  ) then
    raise exception 'Цей допис видалено з Telegram.';
  end if;
  raise exception 'Спочатку перевірте канал і підтвердьте повторну спробу.';
end;
$$;
