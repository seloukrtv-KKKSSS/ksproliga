import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.112.3"
import { defaults, formatPost, toTelegramHtml, youtubeLink, type Goal, type Kind, type Match } from "./format.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const site = Deno.env.get("KSLIGA_PUBLIC_ORIGIN") || "https://ksliga.com"
const publicChannelColumns = "id,title,username,enabled,results_enabled,announcements_enabled,result_template,announcement_template,match_button,stream_button,silent"
const postColumns = "id,match_id,kind,due_at,revision,delivered_revision,message_id,published_at,deleted_at,blocked,error,note,custom_text,author_id"

type Channel = typeof defaults & { id: string; title: string; username: string | null; worker_key?: string }
type Profile = { user_id: string; role: string; is_active: boolean; championship_ids: number[] }
type Post = {
  id: number; match_id: number; kind: Kind; revision: number; delivered_revision: number; message_id: number | null
  published_at: string | null; deleted_at: string | null; attempts: number; lease: string; note: string; custom_text: string | null
  due_at: string; blocked: boolean; error: string | null
}
type Body = Record<string, unknown>
type HistoryPost = Post & {
  matches: { home_team: string; away_team: string } | null
  organizer_profiles: { name: string } | null
}

class RequestError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

class TelegramError extends Error {
  constructor(readonly rejected: boolean, readonly code = 0, readonly retryAfter = 0) {
    super(code ? "Telegram повернув помилку " + code + "." : "Telegram не підтвердив запит.")
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { ...cors, "Cache-Control": "no-store" } })
}

async function telegram<T>(token: string, method: string, body: Record<string, unknown>): Promise<T> {
  try {
    const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    })
    const payload = await response.json()
    if (payload.ok === true) return payload.result as T
    if (method === "editMessageText" && payload.error_code === 400 &&
        typeof payload.description === "string" && payload.description.includes("message is not modified")) {
      return { message_id: body.message_id } as T
    }
    if (method === "deleteMessage" && payload.error_code === 400 &&
        typeof payload.description === "string" && payload.description.includes("message to delete not found")) {
      return true as T
    }
    throw new TelegramError(response.status < 500 && payload.ok === false, Number(payload.error_code) || response.status,
      Number(payload.parameters?.retry_after) || 0)
  } catch (error) {
    if (error instanceof TelegramError) throw error
    throw new TelegramError(false)
  }
}

async function botToken(db: SupabaseClient, channel: string) {
  const { data, error } = await db.rpc("telegram_bot_token", { p_channel: channel })
  if (error || typeof data !== "string" || !data) throw new RequestError("Підключіть бота в налаштуваннях Telegram.", 409)
  return data
}

async function loadChannel(db: SupabaseClient) {
  const { data, error } = await db.from("telegram_channels").select(publicChannelColumns + ",worker_key")
    .order("enabled", { ascending: false }).order("updated_at", { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data as unknown as Channel | null
}

async function loadProfile(db: SupabaseClient, request: Request) {
  const bearer = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1]
  if (!bearer) throw new RequestError("Потрібна авторизація.", 401)
  const { data, error } = await db.auth.getUser(bearer)
  if (error || !data.user) throw new RequestError("Сесія недійсна.", 401)
  const profile = await db.from("organizer_profiles").select("user_id,role,is_active,championship_ids").eq("user_id", data.user.id).maybeSingle()
  if (profile.error) throw profile.error
  if (!profile.data?.is_active) throw new RequestError("Доступ до адмінпанелі закрито.", 403)
  return profile.data as Profile
}

async function loadMatch(db: SupabaseClient, id: number) {
  const { data, error } = await db.from("matches")
    .select("id,championship_id,date,match_time,home_team,away_team,home_score,away_score,penalty_home,penalty_away,is_finished,is_technical_defeat,cup_stage,round,youtube_url,telegram_announce_minutes")
    .eq("id", id).maybeSingle()
  if (error) throw error
  return data as Match | null
}

async function canPublish(db: SupabaseClient, profile: Profile, channel: Channel, match?: Match) {
  if (profile.role === "admin") return true
  if (match && !profile.championship_ids.includes(match.championship_id)) return false
  const { data, error } = await db.from("telegram_channel_organizers").select("user_id")
    .eq("channel_id", channel.id).eq("user_id", profile.user_id).maybeSingle()
  if (error) throw error
  return Boolean(data)
}

async function channelStatus(db: SupabaseClient, profile: Profile, channel: Channel | null) {
  if (!channel || !await canPublish(db, profile, channel)) return { channel: null, canPublish: false }
  return { channel: { id: channel.id, title: channel.title, enabled: channel.enabled, results_enabled: channel.results_enabled, announcements_enabled: channel.announcements_enabled }, canPublish: channel.enabled && channel.results_enabled }
}

function eligible(kind: Kind, match: Match) {
  return kind === "result"
    ? match.is_finished && !match.is_technical_defeat && match.home_score !== null && match.away_score !== null
    : !match.is_finished && Boolean(match.date && match.match_time && !match.match_time.startsWith("00:00") && match.telegram_announce_minutes && youtubeLink(match.youtube_url))
}

async function buildPost(db: SupabaseClient, kind: Kind, match: Match, channel: Channel, note: string, customText: string | null) {
  const [competition, goals] = await Promise.all([
    db.from("championships").select("name").eq("id", match.championship_id).single(),
    kind === "result"
      ? db.from("match_goals").select("id,team_name,player_name,minute,goal_type").eq("match_id", match.id).order("minute", { nullsFirst: false }).order("id")
      : { data: [], error: null },
  ])
  if (competition.error) throw competition.error
  if (goals.error) throw goals.error
  const template = kind === "result" ? channel.result_template : channel.announcement_template
  const text = formatPost(kind, match, (goals.data ?? []) as Goal[], competition.data.name, template, note, customText)
  const streamUrl = kind === "announcement" ? youtubeLink(match.youtube_url) : null
  const buttons = [
    streamUrl && channel.stream_button ? { text: channel.stream_button, url: streamUrl } : null,
    channel.match_button ? { text: channel.match_button, url: new URL("/matches/" + match.id, site).href } : null,
  ].filter(Boolean)
  return { text, buttons }
}

function postUrl(channel: Pick<Channel, "id" | "username">, messageId: number | null) {
  if (!messageId) return null
  if (channel.username) return "https://t.me/" + channel.username + "/" + messageId
  return channel.id.startsWith("-100") ? "https://t.me/c/" + channel.id.slice(4) + "/" + messageId : null
}

async function updateLeased(db: SupabaseClient, post: Pick<Post, "id" | "lease">, values: Record<string, unknown>) {
  const { data, error } = await db.from("telegram_posts").update(values).eq("id", post.id).eq("lease", post.lease).select("id").maybeSingle()
  if (error) throw error
  return Boolean(data)
}

async function deletePublication(db: SupabaseClient, channel: Channel, postId: number) {
  const lease = crypto.randomUUID()
  const now = new Date()
  const { data: post, error } = await db.from("telegram_posts")
    .update({ lease, leased_at: now.toISOString(), sending_new: false })
    .eq("id", postId).eq("channel_id", channel.id).is("deleted_at", null).not("message_id", "is", null)
    .or(`lease.is.null,leased_at.lt.${new Date(now.getTime() - 3 * 60_000).toISOString()}`)
    .select("id,message_id").maybeSingle()
  if (error) throw error
  if (!post) {
    const existing = await db.from("telegram_posts").select("deleted_at,message_id")
      .eq("id", postId).eq("channel_id", channel.id).maybeSingle()
    if (existing.error) throw existing.error
    if (existing.data?.deleted_at) return existing.data.deleted_at as string
    if (!existing.data?.message_id) throw new RequestError("Опублікований допис не знайдено.", 404)
    throw new RequestError("Публікація зараз оновлюється. Спробуйте ще раз за мить.", 409)
  }

  const lock = { id: post.id, lease }
  const release = { lease: null, leased_at: null }
  try {
    const token = await botToken(db, channel.id)
    await telegram<true>(token, "deleteMessage", { chat_id: channel.id, message_id: post.message_id })
    const deletedAt = new Date().toISOString()
    if (!await updateLeased(db, lock, { ...release, deleted_at: deletedAt, blocked: true, error: null })) {
      throw new RequestError("Перевірте, чи допис зник у Telegram, і повторіть дію.", 409)
    }
    return deletedAt
  } catch (cause) {
    await updateLeased(db, lock, release)
    if (cause instanceof TelegramError) {
      if (cause.code === 403 || cause.code === 401) {
        throw new RequestError("Бот не може видалити допис. Перевірте токен і права бота в каналі.", 422)
      }
      if (cause.code === 400) {
        throw new RequestError("Telegram відхилив видалення. Перевірте права бота. Bot API зазвичай дозволяє видаляти дописи протягом 48 годин після публікації.", 422)
      }
      throw new RequestError("Telegram не підтвердив видалення. Спробуйте ще раз.", 502)
    }
    throw cause
  }
}

async function deliver(db: SupabaseClient, channel: Channel, token: string, post: Post) {
  const release = { lease: null, leased_at: null, sending_new: false }
  let attempted = false
  try {
    const match = await loadMatch(db, post.match_id)
    if (!match || !eligible(post.kind, match)) {
      await updateLeased(db, post, { ...release, delivered_revision: post.revision })
      return
    }

    // The local kickoff is in Europe/Kyiv. Refuse delayed first sends after the match started.
    if (post.kind === "announcement" && !post.message_id) {
      const nowInKyiv = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Kyiv", dateStyle: "short", timeStyle: "medium", hourCycle: "h23",
      }).format(new Date()).replace(" ", "T")
      if (nowInKyiv >= match.date + "T" + match.match_time) {
        await updateLeased(db, post, { ...release, delivered_revision: post.revision })
        return
      }
    }

    const { text, buttons } = await buildPost(db, post.kind, match, channel, post.note, post.custom_text)
    if (!text) throw new RequestError("Шаблон сформував порожній текст.")

    const request = await db.from("telegram_posts").update({ sending_new: !post.message_id })
      .eq("id", post.id).eq("lease", post.lease).eq("revision", post.revision)
      .lt("delivered_revision", post.revision).select("id").maybeSingle()
    if (request.error) throw request.error
    if (!request.data) {
      await updateLeased(db, post, release)
      return
    }

    attempted = true
    const result = await telegram<{ message_id: number }>(token, post.message_id ? "editMessageText" : "sendMessage", {
      chat_id: channel.id,
      ...(post.message_id ? { message_id: post.message_id } : { disable_notification: channel.silent }),
      text: toTelegramHtml(text),
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: buttons.length ? [buttons] : [] },
    })
    await updateLeased(db, post, {
      ...release, message_id: result.message_id, delivered_revision: post.revision,
      published_at: new Date().toISOString(), error: null, attempts: 0,
    })
  } catch (error) {
    const unclear = attempted && !post.message_id && (!(error instanceof TelegramError) || !error.rejected)
    const attempts = post.attempts + 1
    const code = error instanceof TelegramError ? error.code : 0
    const blocked = unclear || attempts >= 5 || [400, 401, 403, 404].includes(code) || error instanceof RequestError
    const delay = Math.max(error instanceof TelegramError ? error.retryAfter : 0, 60 * 2 ** (attempts - 1))
    const message = unclear ? "Telegram не підтвердив відправлення. Перевірте канал перед повтором."
      : error instanceof TelegramError || error instanceof RequestError ? error.message : "Не вдалося підготувати або зберегти публікацію."
    await updateLeased(db, post, {
      ...release, blocked, attempts, error: message,
      due_at: new Date(Date.now() + delay * 1000).toISOString(),
    })
  }
}

async function runWorker(db: SupabaseClient, channel: Channel, matchId: number | null) {
  if (!channel.enabled) return 0
  const token = await botToken(db, channel.id)
  const { data, error } = await db.rpc("telegram_claim", { p_channel: channel.id, p_match: matchId })
  if (error) throw error
  const posts = (data ?? []) as Post[]
  const outcomes = await Promise.allSettled(posts.map((post) => deliver(db, channel, token, post)))
  if (outcomes.some((outcome) => outcome.status === "rejected")) throw new Error("Telegram queue processing failed")
  return posts.length
}

function adminOnly(profile: Profile) {
  if (profile.role !== "admin") throw new RequestError("Ця дія доступна лише головному адміністратору.", 403)
}

function input(value: unknown, max: number) {
  if (typeof value !== "string") return ""
  if (value.length > max) throw new RequestError("Скоротіть текст або значення поля.")
  return value.trim()
}

async function checkConnection(db: SupabaseClient, body: Body, existing: Channel | null) {
  const target = input(body.target, 80)
  if (!/^(@[A-Za-z0-9_]{5,}|-100\d+)$/.test(target)) throw new RequestError("Вкажіть @username або числовий ID каналу.")
  const provided = input(body.token, 128)
  if (provided && !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(provided)) throw new RequestError("Перевірте формат токена BotFather.")
  const token = provided || (existing ? await botToken(db, existing.id) : "")
  if (!token) throw new RequestError("Введіть токен бота.")
  try {
    const [bot, chat] = await Promise.all([
      telegram<{ id: number; username: string }>(token, "getMe", {}),
      telegram<{ id: number; type: string; title: string; username?: string }>(token, "getChat", { chat_id: target }),
    ])
    if (chat.type !== "channel") throw new RequestError("Вибрана ціль має бути каналом Telegram.")
    const member = await telegram<{ status: string; can_post_messages?: boolean }>(token, "getChatMember", { chat_id: chat.id, user_id: bot.id })
    if (member.status !== "creator" && (member.status !== "administrator" || !member.can_post_messages)) {
      throw new RequestError("Додайте бота до адміністраторів каналу з правом публікації.")
    }
    return { token, chat, bot: bot.username, replace: Boolean(provided) || String(chat.id) !== existing?.id }
  } catch (error) {
    if (error instanceof TelegramError) throw new RequestError("Не вдалося перевірити бота й канал. Перевірте токен, ID та права бота.", 422)
    throw error
  }
}

async function saveSettings(db: SupabaseClient, body: Body, channel: Channel | null, baseUrl: string) {
  const connection = await checkConnection(db, body, channel)
  const { chat, token, replace } = connection
  const s = body.settings as Body | undefined
  const settings = {
    enabled: s?.enabled === true,
    results_enabled: s?.results_enabled === true,
    announcements_enabled: s?.announcements_enabled === true,
    result_template: input(s?.result_template, 1500) || defaults.result_template,
    announcement_template: input(s?.announcement_template, 1500) || defaults.announcement_template,
    match_button: input(s?.match_button, 48),
    stream_button: input(s?.stream_button, 48),
    silent: s?.silent === true,
  }
  const organizers = Array.isArray(body.organizers) ? body.organizers.slice(0, 500) : []
  if (organizers.some((id) => typeof id !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))) {
    throw new RequestError("Некоректний список організаторів.")
  }
  const { error } = await db.rpc("telegram_save_channel", {
    p_id: String(chat.id), p_title: chat.title, p_username: chat.username ?? null,
    p_token: replace ? token : null, p_worker_url: new URL("/functions/v1/telegram-publisher", baseUrl).href,
    p_settings: settings, p_organizers: organizers,
  })
  if (error) throw error
  return { title: chat.title, id: String(chat.id), username: chat.username || null, bot: connection.bot }
}

async function adminSettings(db: SupabaseClient, channel: Channel | null) {
  const [organizers, grants, history] = await Promise.all([
    db.from("organizer_profiles").select("user_id,name").eq("role", "organizer").eq("is_active", true).order("name"),
    channel ? db.from("telegram_channel_organizers").select("user_id").eq("channel_id", channel.id) : { data: [], error: null },
    channel ? db.from("telegram_posts").select(postColumns + ",matches(home_team,away_team),organizer_profiles(name)")
      .eq("channel_id", channel.id).order("id", { ascending: false }).limit(30)
      .overrideTypes<HistoryPost[], { merge: false }>() : { data: [], error: null },
  ])
  if (organizers.error || grants.error || history.error) throw organizers.error || grants.error || history.error
  const settings = channel ? Object.fromEntries(publicChannelColumns.split(",").map((key) => [key, channel[key as keyof Channel]])) : defaults
  return {
    settings, organizers: organizers.data, grants: (grants.data ?? []).map(({ user_id }) => user_id),
    history: (history.data ?? []).map((post) => ({ ...post, url: channel && !post.deleted_at ? postUrl(channel, post.message_id) : null })),
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors })
  if (request.method !== "POST") return json({ error: "Метод не підтримується." }, 405)
  try {
    const url = Deno.env.get("SUPABASE_URL")
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    if (!url || !key) throw new RequestError("Сервіс публікацій не налаштовано.", 503)
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const body = await request.json().catch(() => null) as Body | null
    if (!body || typeof body !== "object") throw new RequestError("Некоректний запит.")
    const channel = await loadChannel(db)
    if (body.action === "worker") {
      if (!channel?.enabled || !channel.worker_key || request.headers.get("x-telegram-worker") !== channel.worker_key) {
        throw new RequestError("Доступ заборонено.", 403)
      }
      return json({ processed: await runWorker(db, channel, null) })
    }

    const profile = await loadProfile(db, request)
    if (body.action === "status") return json(await channelStatus(db, profile, channel))
    if (body.action === "settings" || body.action === "save" || body.action === "check") {
      adminOnly(profile)
      if (body.action === "settings") return json(await adminSettings(db, channel))
      if (body.action === "save") return json(await saveSettings(db, body, channel, url))
      const { chat, bot } = await checkConnection(db, body, channel)
      return json({ title: chat.title, bot })
    }
    if (body.action === "delete") {
      adminOnly(profile)
      if (!channel || channel.id !== body.channelId) throw new RequestError("Канал змінився. Оновіть сторінку.", 409)
      const postId = body.postId
      if (typeof postId !== "number" || !Number.isSafeInteger(postId) || postId < 1) throw new RequestError("Некоректний допис.")
      return json({ deletedAt: await deletePublication(db, channel, postId) })
    }
    if (body.action === "retry") {
      adminOnly(profile)
      if (!channel?.enabled) throw new RequestError("Спочатку увімкніть канал.", 409)
      const postId = body.postId
      if (typeof postId !== "number" || !Number.isSafeInteger(postId) || postId < 1 || body.confirmed !== true) {
        throw new RequestError("Перевірте канал і підтвердьте повторну спробу.")
      }
      const { data: retryPost, error } = await db.from("telegram_posts")
        .update({ blocked: false, error: null, attempts: 0, due_at: new Date().toISOString(), sending_new: false })
        .eq("id", postId).eq("channel_id", channel.id).eq("blocked", true).is("deleted_at", null).is("lease", null).not("match_id", "is", null)
        .select("match_id").maybeSingle()
      if (error) throw error
      if (!retryPost) throw new RequestError("Ця публікація вже не потребує повтору.", 409)
      await runWorker(db, channel, retryPost.match_id)
      return json({ success: true })
    }

    if (body.action !== "preview" && body.action !== "publish") throw new RequestError("Невідома дія.")
    if (!channel?.enabled || !channel.results_enabled) throw new RequestError("Публікацію результатів у Telegram вимкнено.", 409)
    const id = body.matchId
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) throw new RequestError("Некоректний матч.")
    const match = await loadMatch(db, id)
    if (!match) throw new RequestError("Матч не знайдено.", 404)
    if (!await canPublish(db, profile, channel, match)) throw new RequestError("Вам не надано право публікації для цього турніру й каналу.", 403)
    if (!eligible("result", match)) throw new RequestError("Спочатку збережіть матч із рахунком і позначкою «Матч завершено».", 409)

    if (body.action === "publish") {
      if (body.channelId !== channel.id) throw new RequestError("Канал змінився. Відкрийте редактор повторно.", 409)
      const note = input(body.note, 500)
      const customText = body.custom === true ? input(body.text, 3900) : null
      if (body.custom === true && !customText) throw new RequestError("Напишіть текст публікації.")
      const { error } = await db.rpc("telegram_queue_manual", {
        p_channel: channel.id, p_match: id, p_kind: "result", p_actor: profile.user_id,
        p_note: note, p_text: customText, p_retry: body.retry === true,
      })
      if (error?.code === "P0001") throw new RequestError(error.message, 409)
      if (error) throw error
      await runWorker(db, channel, id)
    }

    const { data: post, error } = await db.from("telegram_posts").select(postColumns)
      .eq("channel_id", channel.id).eq("match_id", id).eq("kind", "result").maybeSingle()
    if (error) throw error
    const preview = await buildPost(db, "result", match, channel, "", null)
    return json({
      ...preview, channelId: channel.id, channelTitle: channel.title,
      post: post ? { ...post, url: post.deleted_at ? null : postUrl(channel, post.message_id) } : null,
    })
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status)
    console.error("Telegram publisher request failed")
    return json({ error: "Не вдалося виконати дію Telegram. Спробуйте ще раз." }, 500)
  }
})
