"use client"

import { TournamentSponsors } from "@/components/tournament-sponsors"
import Link from "@/components/detail-link"
import { ArrowLeft, Award, Goal, ShieldAlert, UserRound } from "lucide-react"
import { LocalMatchDateTime, ViewerTimeZoneNote } from "@/components/local-time"
import { useDetailSnapshot } from "@/components/use-detail-snapshot"
import { loadDetail, type Snapshot } from "./data"

export default function Detail({ initial, generatedAt }: { initial: Snapshot; generatedAt: number }) {
  const data = useDetailSnapshot(initial, initial.player.id, generatedAt, 900_000, loadDetail)
  if (!data) return <main className="detail-page"><Link href="/">Запис недоступний. На головну</Link></main>
  const { player, team, events, matches } = data
  const matchById = new Map(matches.map((item) => [item.id, item]))
  const backHref = "/?section=scorers"

  return (
    <main className="detail-page">
      <TournamentSponsors championshipId={player.championship_id} placement="player" />
      <div className="detail-page__container">
        <Link back href={backHref} className="detail-back"><ArrowLeft /> Назад</Link>
        <section className="profile-hero liquid-glass-card">
          <div className="profile-hero__avatar"><UserRound /></div>
          <div>
            <span className="glass-badge"><Award /> Профіль гравця</span>
            <h1>{player.name}</h1>
            <p>{team ? <Link href={`/teams/${team.id}`}>{team.name}</Link> : player.team}</p>
          </div>
        </section>

        <div className="profile-stats profile-stats--three">
          <div><Goal /><strong>{player.goals}</strong><span>голів</span></div>
          <div><ShieldAlert className="text-amber-600" /><strong>{player.yellow_cards ?? 0}</strong><span>жовтих карток</span></div>
          <div><ShieldAlert className="text-red-600" /><strong>{player.red_cards ?? 0}</strong><span>червоних карток</span></div>
        </div>

        <section className="detail-card">
          <div className="detail-card__title"><Goal /> Події у матчах</div>
          <ViewerTimeZoneNote className="mb-3 text-xs text-slate-500" />
          <div className="player-events">
            {events.map((event) => {
              const match = matchById.get(event.matchId)
              if (!match) return null
              return (
                <Link href={`/matches/${match.id}`} key={event.key}>
                  <span><LocalMatchDateTime match={match} mode="date" showTimeZone={false} /></span>
                  <div className="min-w-0">
                    <strong className="block">{match.home_team} — {match.away_team}</strong>
                    <small className={`block text-[11px] font-semibold ${event.color}`}>{event.label}</small>
                  </div>
                  <b>{event.minute != null ? `${event.minute}′` : "—"}</b>
                </Link>
              )
            })}
            {!events.length && <p className="detail-empty">Детальні події матчів ще не внесено.</p>}
          </div>
        </section>
      </div>
    </main>
  )
}
