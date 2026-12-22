import {
  getChampionships,
  getMatchById,
  getMatchCards,
  getMatchGoals,
  getMatchVoting,
  getTeams,
  getVotingCandidates,
} from "@/lib/database"

export async function loadDetail(id: number, read = getMatchById) {
  const match = await read(id)
  if (!match) return null
  const [teams, goals, cards, voting, candidates, championships] = await Promise.all([
    getTeams(match.championship_id, true),
    getMatchGoals(match.id, true),
    getMatchCards(match.id, true),
    getMatchVoting(match.id, true),
    getVotingCandidates(match.id, true),
    getChampionships(true),
  ])
  const championship = championships.find((item) => item.id === match.championship_id)
  const votingWinner = voting ? [...candidates].sort((a, b) => b.votes - a.votes)[0] : undefined
  return { match, teams, goals, cards, votingWinner, championship }
}

export type Snapshot = NonNullable<Awaited<ReturnType<typeof loadDetail>>>
