import { getChampionships, getMatchesForTeam, getPlayers, getTeamById, getTeams } from "@/lib/database"
import { buildLeagueTable } from "@/lib/league-utils"
import { compareMatchesByDate } from "@/lib/match-utils"

export const normalizeName = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("uk")

export async function loadDetail(id: number, read = getTeamById) {
  const team = await read(id)
  if (!team) return null
  const [matches, teams, players, championships] = await Promise.all([
    getMatchesForTeam(team.name, team.championship_id, true),
    getTeams(team.championship_id, true),
    getPlayers(team.championship_id),
    getChampionships(true),
  ])
  const standing = buildLeagueTable(matches, teams).find((row) => row.name === team.name)
  const championship = championships.find((item) => item.id === team.championship_id)
  const teamPlayers = players.filter((player) => normalizeName(player.team) === normalizeName(team.name))
  const rosterNames = team.roster ?? teamPlayers.map((player) => player.name)
  const finished = matches.filter((match) => match.is_finished)
  const upcoming = matches.filter((match) => !match.is_finished).sort(compareMatchesByDate)
  const recent = [...finished].sort((a, b) => compareMatchesByDate(a, b, true)).slice(0, 5)
  const finishedCount = finished.length
  return { team, championship, standing, teamPlayers, rosterNames, finishedCount, upcoming, recent }
}

export type Snapshot = NonNullable<Awaited<ReturnType<typeof loadDetail>>>
