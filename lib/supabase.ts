import { createClient } from "@supabase/supabase-js"

const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
const configuredKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

function isHttpUrl(value?: string): value is string {
  if (!value) return false

  try {
    const url = new URL(value)
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname)
  } catch {
    return false
  }
}

function isUsablePublicKey(value?: string): value is string {
  return Boolean(value && value.length >= 20 && !/^\*+$/.test(value) && !value.includes("placeholder"))
}

export const isSupabaseConfigured = isHttpUrl(configuredUrl) && isUsablePublicKey(configuredKey)

const supabaseUrl = isSupabaseConfigured && configuredUrl ? configuredUrl : "https://placeholder.supabase.co"
const supabaseAnonKey = isSupabaseConfigured && configuredKey ? configuredKey : "placeholder-anon-key"

if (!isSupabaseConfigured && process.env.NODE_ENV === "development") {
  console.warn("Supabase is not configured; the app will use local demo data.")
}

// Cache only anonymous, public REST reads in this tab. Never store credentials.
const publicReadTtl = new Map([
  ["championships", 120_000], ["teams", 120_000], ["players", 60_000],
  ["matches", 20_000], ["match_goals", 30_000], ["match_cards", 30_000],
  ["tournament_sponsors", 120_000],
])
type PublicRead = { text: string; status: number; headers: [string, string][]; until: number }
const reads = new Map<string, PublicRead>()
const pending = new Map<string, Promise<PublicRead>>()
let generation = 0

export function clearPublicReads() {
  generation++
  reads.clear()
  pending.clear()
}

async function publicFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (input instanceof Request) return fetch(input, init)
  const request = new Request(input, init)
  const url = new URL(request.url)
  const headers = request.headers
  const auth = headers.get("authorization")
  const table = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1]
  const ttl = table && publicReadTtl.get(table)
  if (request.method !== "GET") {
    const response = await fetch(input, init)
    if (response.ok && !["/rest/v1/rpc/record_user_analytics", "/rest/v1/rpc/update_user_analytics_duration"].includes(url.pathname)) clearPublicReads()
    return response
  }
  if (!ttl || url.origin !== supabaseUrl || headers.get("apikey") !== supabaseAnonKey ||
      (auth && auth !== "Bearer " + supabaseAnonKey) || (headers.get("accept-profile") || "public") !== "public" ||
      request.cache !== "default" || init?.signal ||
      url.search.includes("telegram_") || headers.has("range")) return fetch(input, init)

  const key = JSON.stringify([url.href, headers.get("accept"), headers.get("prefer")])
  const existing = reads.get(key)
  const asResponse = (row: PublicRead) => new Response([204,205,304].includes(row.status) ? null : row.text, { status: row.status, headers: row.headers })
  if (existing && existing.until > Date.now()) return asResponse(existing)
  reads.delete(key)
  const running = pending.get(key)
  if (running) return asResponse(await running)
  const version = generation
  const job = (async () => {
    const response = await fetch(input, init)
    const text = await response.text()
    const row: PublicRead = {
      text, status: response.status, headers: Array.from(response.headers.entries()), until: Date.now() + ttl,
    }
    if (response.ok && version === generation && text.length <= 512_000 &&
        response.headers.get("content-type")?.includes("json") && !/no-store/i.test(response.headers.get("cache-control") || "")) {
      try {
        JSON.parse(text)
        if (reads.size >= 32) reads.delete(reads.keys().next().value!)
        reads.set(key, row)
      } catch { /* Leave malformed payload handling to PostgREST. */ }
    }
    return row
  })()
  pending.set(key, job)
  try {
    return asResponse(await job)
  } finally {
    if (pending.get(key) === job) pending.delete(key)
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: typeof window === "undefined" ? {} : { fetch: publicFetch },
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: true,
    persistSession: true,
  },
})

export interface Championship {
  id: number
  name: string
  season: string
  is_active: boolean
  tournament_type: "league" | "cup"
  sort_order?: number
  created_at: string
}

export interface Team {
  id: number
  name: string
  logo?: string
  city?: string
  roster?: string[]
  championship_id: number
  created_at: string
}

export interface Match {
  id: number
  round: number
  date: string | null
  home_team: string
  away_team: string
  home_score: number | null
  away_score: number | null
  is_finished: boolean
  championship_id: number
  match_time?: string | null
  cup_stage?: string
  cup_fixture_id?: string | null
  cup_leg?: number | null
  is_technical_defeat?: boolean
  technical_winner?: string
  penalty_home?: number | null
  penalty_away?: number | null
  penalty_winner?: string
  youtube_url?: string | null
  telegram_announce_minutes?: number | null
  created_at: string
}

export interface Player {
  id: number
  name: string
  team: string
  goals: number
  yellow_cards?: number
  red_cards?: number
  championship_id: number
  created_at: string
}

export interface MatchGoal {
  id: number
  match_id: number
  player_name: string
  team_name: string
  minute?: number
  goal_type: "regular" | "penalty" | "own_goal"
  created_at: string
}

export interface MatchCard {
  id: number
  match_id: number
  player_name: string
  team_name: string
  minute?: number
  card_type: "yellow" | "red" | "yellow_red"
  created_at: string
}

export interface MatchVoting {
  match_id: number
  is_active: boolean
  start_time: string | null
  end_time: string | null
  created_at: string
}

export interface VotingCandidate {
  id: number
  match_id: number
  player_name: string
  team_name: string
  votes: number
  is_hidden?: boolean
  created_at: string
}

export interface Organizer {
  user_id: string
  name: string
  email: string
  role: "admin" | "organizer"
  championship_ids: number[]
  is_active: boolean
  last_login_at?: string | null
  created_at: string
  updated_at: string
}

export interface Product {
  id: number
  title: string
  description: string
  price: number
  old_price?: number | null
  images: string[]
  badge?: string | null
  instagram_url?: string | null
  is_available: boolean
  sort_order?: number
  is_official?: boolean
  is_approved?: boolean
  author_name?: string
  author_user_id?: string | null
  created_at: string
}

export interface OrganizerLog {
  id: number
  organizer_name: string
  action_type: string
  description: string
  details?: unknown
  created_at: string
}
