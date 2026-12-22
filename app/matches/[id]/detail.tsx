"use client"

import { TournamentSponsors } from "@/components/tournament-sponsors"
import Link from "@/components/detail-link"
import { ArrowLeft, Award, CalendarDays, Clock, Goal, ShieldAlert, Users } from "lucide-react"
import { MatchDetailActions } from "@/components/match-detail-actions"
import { LocalMatchDateTime, ViewerTimeZoneNote } from "@/components/local-time"
import { TeamDisplay } from "@/components/team-display"
import { YouTubeBroadcast } from "@/components/youtube-broadcast"
import { formatMatchScore } from "@/lib/match-utils"
import { useDetailSnapshot } from "@/components/use-detail-snapshot"
import { loadDetail, type Snapshot } from "./data"

export default function Detail({ initial, generatedAt }: { initial: Snapshot; generatedAt: number }) {
  const data = useDetailSnapshot(initial, initial.match.id, generatedAt, 120_000, loadDetail)
  if (!data) return <main className="detail-page"><Link href="/">Запис недоступний. На головну</Link></main>
  const { match, teams, goals, cards, votingWinner, championship } = data
  const home = teams.find((team) => team.name === match.home_team)
  const away = teams.find((team) => team.name === match.away_team)
  const homeGoals = goals.filter((goal) => goal.team_name === match.home_team)
  const awayGoals = goals.filter((goal) => goal.team_name === match.away_team)
  const homeCards = cards.filter((card) => card.team_name === match.home_team)
  const awayCards = cards.filter((card) => card.team_name === match.away_team)
  const backHref = "/?section=results"

  return (
    <main className="detail-page">
      <TournamentSponsors championshipId={match.championship_id} placement="match" />
      <div className="detail-page__container">
        <Link back href={backHref} className="detail-back"><ArrowLeft /> Назад</Link>

        <section className="match-hero glass-hero">
          <div className="match-hero__meta">
            <span>{championship?.name || "KS LIGA"}</span>
            <span>{match.cup_stage || `Тур ${match.round}`}</span>
          </div>
          <div className="match-hero__teams">
            <Link href={home ? `/teams/${home.id}` : "#"} className="match-hero__team">
              <TeamDisplay teamName={match.home_team} teamLogo={home?.logo} size="lg" showName={false} />
              <strong>{match.home_team}</strong>
              <span>Господарі</span>
            </Link>
            <div className="match-hero__score">
              <span>{formatMatchScore(match)}</span>
              <small>{match.is_finished ? "Матч завершено" : "Заплановано"}</small>
            </div>
            <Link href={away ? `/teams/${away.id}` : "#"} className="match-hero__team">
              <TeamDisplay teamName={match.away_team} teamLogo={away?.logo} size="lg" showName={false} />
              <strong>{match.away_team}</strong>
              <span>Гості</span>
            </Link>
          </div>
          <div className="match-hero__schedule">
            <span><CalendarDays /> <LocalMatchDateTime match={match} mode="date" dateStyle="long" showTimeZone={false} /></span>
            <span><Clock /> <LocalMatchDateTime match={match} mode="time" showTimeZone={false} /></span>
          </div>
          <ViewerTimeZoneNote className="mt-2 text-center text-xs text-slate-500" />
          <MatchDetailActions match={match} teams={teams} championship={championship} />
        </section>

        {match.youtube_url && <YouTubeBroadcast match={match} />}

        <div className="detail-grid">
          <section className="detail-card">
            <div className="detail-card__title"><Goal /> Голи</div>
            <div className="event-columns">
              {[{ name: match.home_team, items: homeGoals }, { name: match.away_team, items: awayGoals }].map((column) => (
                <div key={column.name}>
                  <strong>{column.name}</strong>
                  {column.items.length ? column.items.map((goal) => (
                    <p key={goal.id}><span>{goal.minute ? `${goal.minute}′` : "—"}</span>{goal.player_name}</p>
                  )) : <p className="detail-empty">Немає записів</p>}
                </div>
              ))}
            </div>
          </section>

          <section className="detail-card">
            <div className="detail-card__title"><ShieldAlert /> Картки</div>
            <div className="event-columns">
              {[{ name: match.home_team, items: homeCards }, { name: match.away_team, items: awayCards }].map((column) => (
                <div key={column.name}>
                  <strong>{column.name}</strong>
                  {column.items.length ? column.items.map((card) => (
                    <p key={card.id}><span>{card.minute ? `${card.minute}′` : "—"}</span>{card.player_name}</p>
                  )) : <p className="detail-empty">Немає записів</p>}
                </div>
              ))}
            </div>
          </section>

          <section className="detail-card">
            <div className="detail-card__title"><Users /> Склади команд</div>
            <div className="event-columns">
              {[home, away].map((team, index) => (
                <div key={team?.id || index}>
                  <strong>{team?.name || (index === 0 ? match.home_team : match.away_team)}</strong>
                  {team?.roster?.length ? team.roster.map((player) => <p key={player}>{player}</p>) : <p className="detail-empty">Склад ще не опубліковано</p>}
                </div>
              ))}
            </div>
          </section>

          <section className="detail-card">
            <div className="detail-card__title"><Award /> Лев матчу</div>
            {votingWinner ? (
              <div className="mvp-summary">
                <strong>{votingWinner.player_name}</strong>
                <span>{votingWinner.team_name}</span>
                <b>{votingWinner.votes} голосів</b>
              </div>
            ) : <p className="detail-empty">Голосування або результат ще не опубліковано.</p>}
          </section>
        </div>
      </div>
    </main>
  )
}
