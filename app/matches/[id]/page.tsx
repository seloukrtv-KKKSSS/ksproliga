import { leagueParams } from "@/lib/static-league-params"
import { cache } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getMatchById } from "@/lib/database"
import { formatMatchDateTimeForViewer, formatMatchScore, TOURNAMENT_TIME_ZONE } from "@/lib/match-utils"
import { loadDetail } from "./data"
import Detail from "./detail"

// Shared HTML for visitors and crawlers. Detail refreshes stale data in the browser.
export const revalidate = 10800

export function generateStaticParams() {
  return leagueParams("matches")
}

const snapshotTime = cache(() => Date.now())
const read = cache(getMatchById)

function lookup(id: string) {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound()
  return read(Number(id))
}

type MatchPageProps = {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: MatchPageProps): Promise<Metadata> {
  const { id } = await params
  const match = await lookup(id)
  if (!match) return { title: "Матч не знайдено | KS LIGA" }

  const title = `${match.home_team} — ${match.away_team} | KS LIGA`
  const schedule = formatMatchDateTimeForViewer(match, TOURNAMENT_TIME_ZONE, "dateTime", "long")
  const description = match.is_finished
    ? `Результат ${formatMatchScore(match)}. Протокол матчу KS LIGA.${match.youtube_url ? " Доступний запис трансляції." : ""}`
    : `Матч ${schedule} (за київським часом). Календар KS LIGA.${match.youtube_url ? " Доступна YouTube-трансляція." : ""}`

  return {
    title,
    description,
    openGraph: { title, description, images: [] },
    twitter: { title, description, images: [] },
  }
}

export default async function MatchPage({ params }: MatchPageProps) {
  const { id } = await params
  const match = await lookup(id)
  if (!match) notFound()
  const initial = await loadDetail(match.id, read)
  if (!initial) notFound()
  return <Detail key={id} initial={initial} generatedAt={snapshotTime()} />
}
