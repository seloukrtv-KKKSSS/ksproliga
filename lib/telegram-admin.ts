import { supabase } from "@/lib/supabase"
import { FunctionsHttpError } from "@supabase/supabase-js"

export interface TelegramAccess {
  channel: { id: string; title: string; enabled: boolean; results_enabled: boolean; announcements_enabled: boolean } | null
  canPublish: boolean
}

export interface TelegramPost {
  id: number
  kind: "result" | "announcement"
  due_at: string
  revision: number
  delivered_revision: number
  message_id: number | null
  published_at: string | null
  deleted_at: string | null
  blocked: boolean
  error: string | null
  note: string
  custom_text: string | null
  url: string | null
  matches?: { home_team: string; away_team: string } | null
  organizer_profiles?: { name: string } | null
}

export interface TelegramPreview {
  text: string
  buttons: { text: string; url: string }[]
  channelId: string
  channelTitle: string
  post: TelegramPost | null
}

export interface TelegramSettings {
  id?: string
  title?: string
  username?: string | null
  enabled: boolean
  results_enabled: boolean
  announcements_enabled: boolean
  silent: boolean
  result_template: string
  announcement_template: string
  match_button: string
  stream_button: string
}

export interface TelegramSettingsResponse {
  settings: TelegramSettings
  organizers: { user_id: string; name: string }[]
  grants: string[]
  history: TelegramPost[]
}

export async function telegramRequest<T>(action: string, values: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke<T>("telegram-publisher", { body: { action, ...values } })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    if (typeof detail?.error === "string") throw new Error(detail.error)
  }
  if (error || !data) throw new Error("Сервіс Telegram недоступний. Спробуйте ще раз.")
  return data
}

export function telegramPostStatus(post: TelegramPost) {
  if (post.deleted_at) return "Видалено з Telegram"
  if (post.error) return post.error
  if (post.revision > post.delivered_revision) return post.message_id ? "Очікує оновлення" : "Очікує публікації"
  return post.message_id ? "Опубліковано" : "Публікацію пропущено"
}
