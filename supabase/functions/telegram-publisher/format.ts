export type Kind = "result" | "announcement"

export interface Match {
  id: number
  championship_id: number
  date: string | null
  match_time: string | null
  home_team: string
  away_team: string
  home_score: number | null
  away_score: number | null
  penalty_home: number | null
  penalty_away: number | null
  is_finished: boolean
  is_technical_defeat: boolean | null
  cup_stage: string | null
  round: number
  youtube_url: string | null
  telegram_announce_minutes: number | null
}

export interface Goal {
  id: number
  team_name: string
  player_name: string
  minute: number | null
  goal_type: string | null
}

export const defaults = {
  enabled: true,
  results_enabled: true,
  announcements_enabled: true,
  result_template: "🏁 **ФІНАЛ · {competition}**\n**{home} {score} {away}**\n{penalties}\n{goals}",
  announcement_template: "📺 **ПРЯМА ТРАНСЛЯЦІЯ · {competition}**\n**{home} — {away}**\n🗓 {kickoff}",
  match_button: "Деталі матчу",
  stream_button: "Дивитися трансляцію",
  silent: false,
}

function scorers(match: Match, goals: Goal[], team: string, opponent: string) {
  const relevant = goals.filter((goal) => goal.goal_type === "own_goal" ? goal.team_name === opponent : goal.team_name === team)
  const players = new Map<string, { display: string; minutes: number[]; unknown: number }>()
  for (const goal of relevant) {
    const suffix = goal.goal_type === "own_goal" ? " (авт.)" : goal.goal_type === "penalty" ? " (пен.)" : ""
    const display = goal.player_name + suffix
    const player = players.get(display) ?? { display, minutes: [], unknown: 0 }
    if (goal.minute === null) player.unknown += 1
    else player.minutes.push(goal.minute)
    players.set(display, player)
  }

  return [...players.values()].map(({ display, minutes, unknown }) => {
    const times = minutes.sort((a, b) => a - b).map((minute) => minute + "′").join(", ")
    const count = minutes.length + unknown
    return [display, times, unknown && count > 1 ? "×" + count : ""].filter(Boolean).join(" ")
  }).join("; ")
}

export function formatPost(
  kind: Kind, match: Match, goals: Goal[], championship: string, template: string, note: string, customText: string | null,
) {
  const home = scorers(match, goals, match.home_team, match.away_team)
  const away = scorers(match, goals, match.away_team, match.home_team)
  const goalLines = [
    home && "⚽ " + match.home_team + " — " + home,
    away && "⚽ " + match.away_team + " — " + away,
  ].filter(Boolean).join("\n")
  const date = match.date ? match.date.split("-").reverse().join(".") : "Дата уточнюється"
  const time = match.match_time?.slice(0, 5)
  const values: Record<string, string> = {
    competition: [championship, match.cup_stage || (match.round ? match.round + "-й тур" : "")].filter(Boolean).join(" · "),
    home: match.home_team,
    away: match.away_team,
    score: match.home_score + ":" + match.away_score,
    goals: kind === "result" ? goalLines : "",
    penalties: kind === "result" && match.penalty_home !== null && match.penalty_away !== null
      ? "Пенальті " + match.penalty_home + ":" + match.penalty_away : "",
    kickoff: `${date} · ${time && time !== "00:00" ? `${time} · за Києвом` : "Час уточнюється"}`,
    tournament: championship,
  }
  const lines = template.replace(/\{([a-z_]+)\}/g, (original, key: string) =>
    Object.hasOwn(values, key) ? values[key].replaceAll("**", "＊") : original,
  ).split("\n").filter((line, index, all) =>
    line.trim() || (index > 0 && index < all.length - 1 && all[index - 1].trim() && all[index + 1].trim()),
  ).join("\n").trim()
  const formatted = customText ?? [lines, note].filter(Boolean).join("\n\n")
  const text = formatted.trim()
  return text.length <= 3900 ? text : text.slice(0, 3899).replace(/[\uD800-\uDBFF]$/, "") + "…"
}

export function toTelegramHtml(text: string) {
  const safe = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  return safe.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
}

export function youtubeLink(value: string | null) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" && /^(?:(?:www\.|m\.)?youtube\.com|youtu\.be)$/.test(url.hostname)
      && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}
