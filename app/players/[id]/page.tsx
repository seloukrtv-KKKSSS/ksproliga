import { leagueParams } from "@/lib/static-league-params"
import { cache } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getPlayerById } from "@/lib/database"
import { loadDetail } from "./data"
import Detail from "./detail"

// Shared HTML for visitors and crawlers. Detail refreshes stale data in the browser.
export const revalidate = 43200

export function generateStaticParams() {
  return leagueParams("players")
}

const snapshotTime = cache(() => Date.now())
const read = cache(getPlayerById)

function lookup(id: string) {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound()
  return read(Number(id))
}

type PlayerPageProps = {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: PlayerPageProps): Promise<Metadata> {
  const { id } = await params
  const player = await lookup(id)
  if (!player) return { title: "Гравця не знайдено | KS LIGA" }
  const description = `Статистика ${player.name}: команда ${player.team}, голи, жовті та червоні картки KS LIGA.`
  return { title: `${player.name} | KS LIGA`, description, openGraph: { title: `${player.name} | KS LIGA`, description, images: [] }, twitter: { title: `${player.name} | KS LIGA`, description, images: [] } }
}

export default async function PlayerPage({ params }: PlayerPageProps) {
  const { id } = await params
  const player = await lookup(id)
  if (!player) notFound()
  const initial = await loadDetail(player.id, read)
  if (!initial) notFound()
  return <Detail key={id} initial={initial} generatedAt={snapshotTime()} />
}
