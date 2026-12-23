import { leagueParams } from "@/lib/static-league-params"
import { cache } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getTeamById } from "@/lib/database"
import { loadDetail } from "./data"
import Detail from "./detail"

// Shared HTML for visitors and crawlers. Detail refreshes stale data in the browser.
export const revalidate = 43200

export function generateStaticParams() {
  return leagueParams("teams")
}

const snapshotTime = cache(() => Date.now())
const read = cache(getTeamById)

function lookup(id: string) {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound()
  return read(Number(id))
}

type TeamPageProps = {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: TeamPageProps): Promise<Metadata> {
  const { id } = await params
  const team = await lookup(id)
  if (!team) return { title: "Команду не знайдено | KS LIGA" }
  const description = `Профіль команди ${team.name}: матчі, форма, склад і статистика KS LIGA.`
  return {
    title: `${team.name} | KS LIGA`,
    description,
    openGraph: { title: `${team.name} | KS LIGA`, description, images: team.logo ? [{ url: team.logo }] : [] },
    twitter: { title: `${team.name} | KS LIGA`, description, images: team.logo ? [team.logo] : [] },
  }
}

export default async function TeamPage({ params }: TeamPageProps) {
  const { id } = await params
  const team = await lookup(id)
  if (!team) notFound()
  const initial = await loadDetail(team.id, read)
  if (!initial) notFound()
  return <Detail key={id} initial={initial} generatedAt={snapshotTime()} />
}
