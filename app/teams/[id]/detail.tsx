"use client"

import { TournamentSponsors } from "@/components/tournament-sponsors"
import Link from "@/components/detail-link"
import { ArrowLeft, CalendarDays, MapPin, Shield, Target, Trophy, Users } from "lucide-react"
import { formatMatchScore } from "@/lib/match-utils"
import { SafeImage } from "@/components/safe-image"
import { LocalMatchDateTime, ViewerTimeZoneNote } from "@/components/local-time"
import { useDetailSnapshot } from "@/components/use-detail-snapshot"
import { loadDetail, type Snapshot, normalizeName } from "./data"

export default function Detail({ initial, generatedAt }: { initial: Snapshot; generatedAt: number }) {
  const data = useDetailSnapshot(initial, initial.team.id, generatedAt, 900_000, loadDetail)
  if (!data) return <main className="detail-page"><Link href="/">Запис недоступний. На головну</Link></main>
  const { team, championship, standing, teamPlayers, rosterNames, finishedCount, upcoming, recent } = data
  const backHref = "/?section=table"

  return (
    <main className="detail-page">
      <TournamentSponsors championshipId={team.championship_id} placement="team" />
      <div className="detail-page__container">
        <Link back href={backHref} className="detail-back"><ArrowLeft /> Назад</Link>
        <section className="profile-hero liquid-glass-card">
          <div className="profile-hero__logo">
            <SafeImage src={team.logo || "/placeholder-logo.png"} alt={`Логотип ${team.name}`} width={160} height={160} />
          </div>
          <div>
            <span className="glass-badge"><Shield /> {championship?.name || "KS LIGA"}</span>
            <h1>{team.name}</h1>
            <p>{team.city ? <><MapPin /> {team.city}</> : "Офіційний профіль команди"}</p>
          </div>
        </section>

        <div className="profile-stats">
          <div><Trophy /><strong>{standing?.pts ?? 0}</strong><span>очок</span></div>
          <div><CalendarDays /><strong>{standing?.games ?? finishedCount}</strong><span>матчів</span></div>
          <div><Target /><strong>{standing?.gf ?? 0}:{standing?.ga ?? 0}</strong><span>голи</span></div>
          <div><Users /><strong>{rosterNames.length}</strong><span>гравців</span></div>
        </div>

        <ViewerTimeZoneNote className="mb-3 text-xs text-slate-500" />
        <div className="detail-grid">
          <section className="detail-card">
            <div className="detail-card__title"><CalendarDays /> Наступні матчі</div>
            <div className="profile-match-list">
              {upcoming.length ? upcoming.slice(0, 4).map((match) => (
                <Link href={`/matches/${match.id}`} key={match.id}>
                  <span><LocalMatchDateTime match={match} mode="date" showTimeZone={false} /></span>
                  <strong>{match.home_team} — {match.away_team}</strong>
                  <b>VS</b>
                </Link>
              )) : <p className="detail-empty">Матчі ще не заплановано.</p>}
            </div>
          </section>

          <section className="detail-card">
            <div className="detail-card__title"><Trophy /> Остання форма</div>
            <div className="profile-match-list">
              {recent.length ? recent.map((match) => (
                <Link href={`/matches/${match.id}`} key={match.id}>
                  <span><LocalMatchDateTime match={match} mode="date" showTimeZone={false} /></span>
                  <strong>{match.home_team} — {match.away_team}</strong>
                  <b>{formatMatchScore(match)}</b>
                </Link>
              )) : <p className="detail-empty">Зіграних матчів ще немає.</p>}
            </div>
          </section>

          <section className="detail-card detail-card--wide">
            <div className="detail-card__title"><Users /> Склад</div>
            <div className="roster-grid">
              {rosterNames.map((name, index) => {
                const player = teamPlayers.find((item) => normalizeName(item.name) === normalizeName(name))
                return player
                  ? <Link href={`/players/${player.id}`} key={player.id}><span>{index + 1}</span>{name}</Link>
                  : <div key={`${name}-${index}`}><span>{index + 1}</span>{name}</div>
              })}
              {!rosterNames.length && <p className="detail-empty">Склад ще не опубліковано.</p>}
            </div>
          </section>
        </div>
      </div>
    </main>
  )
}
