import { getMatches, getPlayerById, getPlayerCards, getPlayerGoals, getTeams } from "@/lib/database"
import { compareMatchesByDate } from "@/lib/match-utils"

export async function loadDetail(id: number, read = getPlayerById) {
  const player = await read(id)
  if (!player) return null
  const [goals, cards, allMatches, teams] = await Promise.all([
    getPlayerGoals(player.name, player.team, player.championship_id, true),
    getPlayerCards(player.name, player.team, player.championship_id, true),
    getMatches(player.championship_id, false, true),
    getTeams(player.championship_id, true),
  ])
  const found = teams.find((item) => item.name === player.team)
  const team = found && { id: found.id, name: found.name }
  const ids = new Set([...goals, ...cards].map((event) => event.match_id))
  const matches = allMatches.filter((item) => ids.has(item.id))
  const matchById = new Map(matches.map((match) => [match.id, match]))
  const events = [
    ...goals.map((goal) => ({
      key: `goal-${goal.id}`,
      matchId: goal.match_id,
      minute: goal.minute,
      label: goal.goal_type === "own_goal" ? "Автогол" : goal.goal_type === "penalty" ? "Гол з пенальті" : "Гол",
      color: "text-blue-700",
    })),
    ...cards.map((card) => ({
      key: `card-${card.id}`,
      matchId: card.match_id,
      minute: card.minute,
      label: card.card_type === "yellow" ? "Жовта картка" : card.card_type === "yellow_red" ? "Друга жовта" : "Червона картка",
      color: card.card_type === "yellow" ? "text-amber-700" : "text-red-700",
    })),
  ].filter((event) => matchById.has(event.matchId)).sort((a, b) =>
    compareMatchesByDate(matchById.get(a.matchId)!, matchById.get(b.matchId)!, true)
    || (b.minute ?? 0) - (a.minute ?? 0),
  )
  return { player, team, events, matches }
}

export type Snapshot = NonNullable<Awaited<ReturnType<typeof loadDetail>>>
