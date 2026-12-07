import type { Match } from "@/lib/supabase"
import { getScheduledMatchTime, UNCONFIRMED_MATCH_DATE, UNCONFIRMED_MATCH_TIME } from "./schedule.mjs"

export { getScheduledMatchTime, UNCONFIRMED_MATCH_DATE, UNCONFIRMED_MATCH_TIME } from "./schedule.mjs"

export const TOURNAMENT_TIME_ZONE = "Europe/Kyiv"

type ZonedDateTimeParts = {
  year: string
  month: string
  day: string
  hour: string
  minute: string
}

function getZonedDateTimeParts(value: Date, timeZone: string): ZonedDateTimeParts {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(value)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  ) as Record<keyof ZonedDateTimeParts, string>

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour === "24" ? "00" : values.hour,
    minute: values.minute,
  }
}

function getTimeZoneOffsetMs(value: Date, timeZone: string): number {
  const parts = getZonedDateTimeParts(value, timeZone)
  return Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  ) - value.getTime()
}

export function parseStoredUtcDateTime(value?: string | null): Date | null {
  const trimmed = value?.trim()
  if (!trimmed) return null

  const hasTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)
  const date = new Date(hasTimeZone ? trimmed : `${trimmed}Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTimeForTimeZoneInput(
  value?: string | null,
  timeZone = TOURNAMENT_TIME_ZONE,
): string {
  const date = parseStoredUtcDateTime(value)
  if (!date) return ""

  const parts = getZonedDateTimeParts(date, timeZone)
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

export function parseDateTimeInTimeZone(
  value: string,
  timeZone = TOURNAMENT_TIME_ZONE,
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null

  const [, year, month, day, hour, minute] = match
  const intendedUtcTime = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute))
  let candidate = new Date(intendedUtcTime - getTimeZoneOffsetMs(new Date(intendedUtcTime), timeZone))
  candidate = new Date(intendedUtcTime - getTimeZoneOffsetMs(candidate, timeZone))

  return formatDateTimeForTimeZoneInput(candidate.toISOString(), timeZone) === value
    ? candidate.toISOString()
    : null
}

export function formatDateTimeForViewer(
  value?: string | null,
  locale = "uk-UA",
  timeZone?: string,
): string {
  const date = parseStoredUtcDateTime(value)
  if (!date) return ""

  return new Intl.DateTimeFormat(locale, {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).format(date)
}

export type LocalDateTimeMode = "date" | "time" | "dateTime"
export type LocalDateStyle = "short" | "medium" | "long" | "full"

export function formatInstantForViewer(
  value: string | null | undefined,
  timeZone: string,
  mode: LocalDateTimeMode = "dateTime",
  dateStyle: LocalDateStyle = "short",
): string {
  const date = parseStoredUtcDateTime(value)
  if (!date) return ""

  const dateText = new Intl.DateTimeFormat("uk-UA", {
    timeZone,
    ...(dateStyle === "short" ? { day: "2-digit", month: "2-digit", year: "numeric" } as const : { dateStyle }),
  }).format(date)
  const timeText = new Intl.DateTimeFormat("uk-UA", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)

  if (mode === "date") return dateText
  if (mode === "time") return timeText
  return `${dateText}, ${timeText}`
}

// Match dates and clock times are entered in Kyiv, regardless of the admin's device.
export function getMatchStartIso(match: Pick<Match, "date" | "match_time">): string | null {
  const time = getScheduledMatchTime(match.match_time)
  return match.date && time ? parseDateTimeInTimeZone(`${match.date}T${time}`) : null
}

export function formatMatchDateTimeForViewer(
  match: Pick<Match, "date" | "match_time">,
  timeZone: string,
  mode: LocalDateTimeMode = "dateTime",
  dateStyle: LocalDateStyle = "short",
): string {
  const start = getMatchStartIso(match)
  if (start) return formatInstantForViewer(start, timeZone, mode, dateStyle)

  const time = getScheduledMatchTime(match.match_time)
  const timeText = !match.date && time ? `${time} за Києвом` : UNCONFIRMED_MATCH_TIME
  if (mode === "time") return timeText
  const dateText = match.date
    ? formatInstantForViewer(`${match.date}T00:00:00Z`, "UTC", "date", dateStyle)
    : UNCONFIRMED_MATCH_DATE
  return mode === "date" ? dateText : `${dateText} · ${timeText}`
}

export function getMatchDateRangeForViewer(matches: Match[], timeZone: string): [Match, Match] | [] {
  // Unknown kickoffs retain their scheduled date, so range endpoints must follow
  // displayed dates rather than the noon fallback used to order unscheduled matches.
  const datedMatches = matches.flatMap((match) => match.date ? [{
    match,
    date: formatDateTimeForTimeZoneInput(getMatchStartIso(match), timeZone).slice(0, 10) || match.date,
  }] : []).sort((a, b) => a.date.localeCompare(b.date))
  const first = datedMatches[0]
  const last = datedMatches.at(-1)
  return first && last ? [first.match, last.match] : []
}

export function getMatchDateTime(match: Pick<Match, "date" | "match_time">): Date | null {
  if (!match.date) return null
  const time = getScheduledMatchTime(match.match_time) ?? "12:00"
  const value = parseDateTimeInTimeZone(`${match.date}T${time}`)
  if (value) return new Date(value)

  const fallback = new Date(`${match.date}T${time}:00`)
  return Number.isNaN(fallback.getTime()) ? new Date(match.date) : fallback
}

export function compareMatchesByDate(a: Match, b: Match, descending = false): number {
  const aTime = getMatchDateTime(a)?.getTime()
  const bTime = getMatchDateTime(b)?.getTime()
  if (aTime == null || bTime == null) return Number(aTime == null) - Number(bTime == null)
  return descending ? bTime - aTime : aTime - bTime
}

export function getNextMatchGroup(matches: Match[]): Match[] {
  const matchesWithStartTime = matches
    .map((match) => ({ match, startTime: getMatchDateTime(match)?.getTime() ?? Infinity }))
    .sort((a, b) => (a.startTime === Infinity && b.startTime === Infinity
      ? a.match.round - b.match.round
      : a.startTime - b.startTime) || a.match.id - b.match.id)
  const firstMatch = matchesWithStartTime[0]
  if (!firstMatch) return []

  return matchesWithStartTime
    .filter(({ match, startTime }) => startTime === firstMatch.startTime && (Number.isFinite(startTime) || match.round === firstMatch.match.round))
    .map(({ match }) => match)
}

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/

export function getYouTubeVideoId(value?: string | null): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null

  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
    if (url.protocol !== "https:" && url.protocol !== "http:") return null

    const hostname = url.hostname.toLowerCase().replace(/^www\./, "")
    let candidate: string | null = null

    if (hostname === "youtu.be") {
      candidate = url.pathname.split("/").filter(Boolean)[0] || null
    } else if (["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(hostname)) {
      const parts = url.pathname.split("/").filter(Boolean)
      if (parts[0] === "watch") {
        candidate = url.searchParams.get("v")
      } else if (["embed", "live", "shorts", "v"].includes(parts[0])) {
        candidate = parts[1] || null
      }
    }

    return candidate && YOUTUBE_VIDEO_ID_PATTERN.test(candidate) ? candidate : null
  } catch {
    return null
  }
}

export function normalizeYouTubeUrl(value?: string | null): string | null {
  const videoId = getYouTubeVideoId(value)
  return videoId ? `https://www.youtube.com/watch?v=${videoId}` : null
}

export function getYouTubeEmbedUrl(value?: string | null): string | null {
  const videoId = getYouTubeVideoId(value)
  return videoId ? `https://www.youtube-nocookie.com/embed/${videoId}` : null
}

export type MatchBroadcastState = "scheduled" | "broadcast" | "recording"

export function getMatchBroadcastState(
  match: Pick<Match, "date" | "match_time" | "is_finished">,
  now = new Date(),
): MatchBroadcastState {
  if (match.is_finished) return "recording"
  const start = getMatchStartIso(match)
  return !start || Date.parse(start) > now.getTime() ? "scheduled" : "broadcast"
}

export function getMatchBroadcastLabel(
  match: Pick<Match, "date" | "match_time" | "is_finished">,
  now = new Date(),
): string {
  const state = getMatchBroadcastState(match, now)
  if (state === "recording") return "Запис трансляції"
  if (state === "scheduled") return "Запланована трансляція"
  return "Трансляція матчу"
}

export function formatMatchScore(match: Match): string {
  if (!match.is_finished) return "VS"
  if (match.is_technical_defeat) {
    return match.technical_winner === match.home_team ? "+:-" : "-:+"
  }

  const score = `${match.home_score ?? 0} : ${match.away_score ?? 0}`
  if (match.penalty_home == null || match.penalty_away == null) return score
  return `${score} (${match.penalty_home}:${match.penalty_away} пен.)`
}

function toIcsDate(value: Date): string {
  return value.toISOString().replaceAll("-", "").replaceAll(":", "").replace(/\.\d{3}Z$/, "Z")
}

function escapeIcs(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll("\n", "\\n")
}

export function createMatchCalendarEvent(match: Match, origin = "https://ksliga.com"): string {
  if (!match.date) return ""
  const kickoff = getMatchStartIso(match)
  const start = kickoff ? new Date(kickoff) : null
  const dates = start ? [
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(new Date(start.getTime() + 2 * 60 * 60 * 1000))}`,
  ] : [`DTSTART;VALUE=DATE:${match.date.replaceAll("-", "")}`]
  const title = `${match.home_team} — ${match.away_team}`
  const url = `${origin.replace(/\/$/, "")}/matches/${match.id}`
  const alarm = start ? [
    "BEGIN:VALARM",
    "TRIGGER:-PT60M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(`Скоро матч ${title}`)}`,
    "END:VALARM",
  ] : []

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//KS LIGA//Match Calendar//UK",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:match-${match.id}@ksliga.com`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    ...dates,
    `SUMMARY:${escapeIcs(title)}`,
    `DESCRIPTION:${escapeIcs(`Матч KS LIGA. ${start ? "" : `${UNCONFIRMED_MATCH_TIME}. `}Деталі: ${url}`)}`,
    `URL:${url}`,
    ...alarm,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n")
}
