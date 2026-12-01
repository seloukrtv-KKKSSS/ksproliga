"use client"

import type React from "react"

import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import dynamic from "next/dynamic"
import { SafeImage } from "@/components/safe-image"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Plus,
  Edit,
  Trash2,
  Settings,
  Users,
  Calendar,
  Target,
  Clock,
  Trophy,
  Crown,
  AlertTriangle,
  Crosshair,
  Star,
  ChevronUp,
  ChevronDown,
  UserCheck,
  Check,
  ShoppingBag,
  BarChart3,
  Activity,
  Eye,
  EyeOff,
  UserPlus,
  Hourglass,
  Search,
  Tv,
  ExternalLink,
  RotateCw,
  ImagePlus,
  Send,
} from "lucide-react"
import {
  getChampionships,
  addChampionship,
  updateChampionship,
  deleteChampionship,
  updateChampionshipsOrder,
  getOrganizers,
  addOrganizer,
  updateOrganizer,
  deleteOrganizer,
  getProducts,
  addProduct,
  updateProduct,
  deleteProduct,
  getTeams,
  addTeam,
  updateTeam,
  deleteTeam,
  getMatches,
  addMatch,
  updateMatch,
  deleteMatch,
  getPlayers,
  getMatchGoals,
  addMatchGoal,
  deleteMatchGoal,
  getMatchCards,
  addMatchCard,
  deleteMatchCard,
  formatTime,
  getMatchStatusInfo,
  sortChampionships,
  getMatchVoting,
  getVotingCandidates,
  getChampionshipVotings,
  createOrUpdateVoting,
  setVotingActiveState,
  addVotingCandidate,
  deleteVotingCandidate,
  toggleVotingCandidateVisibility,
  updateVotingCandidate,
  getAnalyticsSummary,
  getOrganizerLogs,
  logOrganizerAction,
  clearOrganizerLogs,
} from "@/lib/database"
import type { Championship, Team, Match, Player, MatchGoal, MatchCard, MatchVoting, VotingCandidate, Organizer, Product, OrganizerLog } from "@/lib/supabase"
import type { AnalyticsPeriod, AnalyticsSummary } from "@/lib/database"
import {
  formatDateTimeForViewer,
  formatDateTimeForTimeZoneInput,
  normalizeYouTubeUrl,
  parseDateTimeInTimeZone,
  parseStoredUtcDateTime,
  TOURNAMENT_TIME_ZONE,
} from "@/lib/match-utils"
import { YouTubeExternalLink } from "@/components/youtube-external-link"
import { MatchPlayerEvents, type QuickEventType } from "@/components/admin/match-player-events"
import { DeleteMatchDialog } from "@/components/admin/delete-match-dialog"
import type { MatchDeletionPlan } from "@/lib/database"
import { MatchEventEditor, type EditableMatchEvent } from "@/components/admin/match-event-editor"
import { PlayerStatisticsModule } from "@/components/admin/player-statistics-module"
import { normalizeRoster, normalizePlayerName, playerNameKey } from "@/lib/player-stats"
import { telegramRequest, type TelegramAccess } from "@/lib/telegram-admin"

const OrganizersModule = dynamic(
  () => import("@/components/admin/organizers-module").then((module) => module.OrganizersModule),
  { loading: () => <div className="admin-step-card text-sm text-slate-500">Завантаження модуля доступів…</div> },
)

const CupDesigner = dynamic(() => import("@/components/admin/cup-designer").then((module) => module.CupDesigner))
const TournamentSponsorsModule = dynamic(() => import("@/components/admin/tournament-sponsors-module").then((module) => module.TournamentSponsorsModule))

const PosterEditor = dynamic(() => import("@/components/posters/poster-editor"), { ssr: false })
const TelegramPostEditor = dynamic(() => import("@/components/admin/telegram-publisher").then((module) => module.TelegramPostEditor))
const TelegramSettingsPanel = dynamic(() => import("@/components/admin/telegram-publisher").then((module) => module.TelegramSettingsPanel))

const CUP_STAGES = ["1/32 фіналу", "1/16 фіналу", "1/8 фіналу", "1/4 фіналу", "1/2 фіналу", "Фінал"]

const ANALYTICS_SECTION_NAMES: Record<string, string> = {
  overview: "Огляд",
  table: "Турнірна таблиця",
  calendar: "Календар матчів",
  results: "Результати матчів",
  scorers: "Статистика гравців",
  lion: "Голосування (Лев матчу)",
  shop: "Магазин KS Shop",
  games: "KS Games",
  cup: "Кубок",
}

const formatAnalyticsDuration = (seconds: number): string => {
  if (seconds <= 0) return "0с"
  if (seconds < 60) return `${seconds}с`
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  if (minutes < 60) return `${minutes}хв ${remainingSeconds}с`
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${hours}год ${remainingMinutes}хв`
}

const getErrorMessage = (error: unknown): string => {
  if (!error) return "Невідома помилка"
  if (error instanceof Error) return error.message
  if (typeof error === "object" && error !== null) {
    const errObj = error as Record<string, unknown>
    if (typeof errObj.message === "string" && errObj.message.trim() !== "") {
      return errObj.message
    }
    if (typeof errObj.details === "string" && errObj.details.trim() !== "") {
      return errObj.details
    }
    if (typeof errObj.hint === "string" && errObj.hint.trim() !== "") {
      return errObj.hint
    }
    try {
      return JSON.stringify(error)
    } catch {
      return String(error)
    }
  }
  return String(error)
}

interface AdminPanelProps {
  onLogout: () => void
  currentChampionshipId: number
  onChampionshipChange: (id: number) => void
  isMainAdmin?: boolean
  allowedChampionshipIds?: number[] | "all"
  organizerName?: string
  onDataChange?: () => void
}

export function AdminPanel({
  onLogout,
  currentChampionshipId,
  onChampionshipChange,
  isMainAdmin = true,
  allowedChampionshipIds = "all",
  organizerName,
  onDataChange,
}: AdminPanelProps) {
  const [championships, setChampionships] = useState<Championship[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [matches, setMatches] = useState<Match[]>([])
  const [matchToDelete, setMatchToDelete] = useState<Match | null>(null)
  const [players, setPlayers] = useState<Player[]>([])
  const [playerStatsLoadFailed, setPlayerStatsLoadFailed] = useState(false)
  const [organizers, setOrganizers] = useState<Organizer[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(false)

  // Product form state
  const [productForm, setProductForm] = useState({
    title: "",
    description: "",
    price: "",
    old_price: "",
    images: "",
    badge: "ХІТ",
    instagram_url: "https://www.instagram.com/ks_fan.shop/",
    is_available: true,
    is_official: true,
    author_name: "",
  })
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [adminShopFilter, setAdminShopFilter] = useState<"all" | "official" | "pending" | "approved_announcements">("all")

  // Organizer form state
  const [organizerForm, setOrganizerForm] = useState<{
    name: string
    email: string
    championship_ids: number[]
  }>({
    name: "",
    email: "",
    championship_ids: [],
  })

  // Check if organizer has no tournaments assigned
  const hasNoChampionships = !isMainAdmin && (
    championships.length === 0 ||
    (Array.isArray(allowedChampionshipIds) && allowedChampionshipIds.length === 0)
  )

  const [activeAdminTab, setActiveAdminTab] = useState<string>("championships")
  const adminTabRef = useRef(activeAdminTab)
  const visibleAdminTab = hasNoChampionships ? "shop" : activeAdminTab
  const [editingOrganizer, setEditingOrganizer] = useState<Organizer | null>(null)
  const [organizerNotice, setOrganizerNotice] = useState<{ type: "success" | "error"; text: string } | null>(null)

  // Championship form state
  const [championshipForm, setChampionshipForm] = useState<{
    name: string
    season: string
    is_active: boolean
    tournament_type: "league" | "cup"
  }>({
    name: "",
    season: "",
    is_active: false,
    tournament_type: "league",
  })
  const [editingChampionship, setEditingChampionship] = useState<Championship | null>(null)

  // Team form state
  const [teamForm, setTeamForm] = useState({ name: "", logo: "", city: "", roster_text: "" })
  const [editingTeam, setEditingTeam] = useState<Team | null>(null)
  const teamFormRef = useRef<HTMLFormElement>(null)

  // Match form state
  const [matchForm, setMatchForm] = useState({
    round: 1,
    date: "",
    home_team: "",
    away_team: "",
    home_score: "",
    away_score: "",
    is_finished: false,
    match_time: "",
    youtube_url: "",
    telegram_announce_hours: "",
    cup_stage: "",
    is_technical_defeat: false,
    technical_winner: "",
    penalty_home: "",
    penalty_away: "",
    penalty_winner: "",
    finished_after_penalties: false,
  })
  const [editingMatch, setEditingMatch] = useState<Match | null>(null)
  const matchFormRef = useRef<HTMLFormElement>(null)
  const [telegramAccess, setTelegramAccess] = useState<TelegramAccess | null>(null)
  const [telegramMatchId, setTelegramMatchId] = useState<number | null>(null)
  const refreshTelegramAccess = useCallback(async () => {
    await telegramRequest<TelegramAccess>("status").then(setTelegramAccess, () => setTelegramAccess(null))
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshTelegramAccess() }, 0)
    return () => window.clearTimeout(timer)
  }, [refreshTelegramAccess])
  const canScheduleTelegram = Boolean(telegramAccess?.channel?.enabled && telegramAccess.channel.announcements_enabled)
  const includeTelegram = Boolean(telegramAccess?.channel)
  const telegramLeadHours = matchForm.telegram_announce_hours ? Number(matchForm.telegram_announce_hours) : null
  const telegramLeadMinutes = telegramLeadHours === null ? null : Math.round(telegramLeadHours * 60)
  const validTelegramLead = telegramLeadMinutes !== null && Number.isInteger(telegramLeadMinutes) && telegramLeadMinutes >= 1 && telegramLeadMinutes <= 2_147_483_647
  const telegramKickoff = matchForm.date && matchForm.match_time
    ? parseDateTimeInTimeZone(`${matchForm.date}T${formatTime(matchForm.match_time)}`) : null
  const telegramAnnouncementAt = telegramKickoff && telegramLeadMinutes !== null && validTelegramLead
    ? new Date(new Date(telegramKickoff).getTime() - telegramLeadMinutes * 60_000).toISOString() : null
  const [posterTarget, setPosterTarget] = useState<{
    mode: "match" | "round"
    championshipId: number
    matchIds: number[]
  } | null>(null)

  // Match goals and cards state
  const [selectedMatchForGoals, setSelectedMatchForGoals] = useState<Match | null>(null)
  const [matchGoals, setMatchGoals] = useState<MatchGoal[]>([])
  const [matchCards, setMatchCards] = useState<MatchCard[]>([])
  const [editingEvent, setEditingEvent] = useState<EditableMatchEvent | null>(null)
  const [matchEventsLoading, setMatchEventsLoading] = useState(false)
  const [matchEventsError, setMatchEventsError] = useState(false)
  const matchEventsRequestRef = useRef(0)
  useEffect(() => {
    if (!selectedMatchForGoals) return
    const frame = window.requestAnimationFrame(() => document.getElementById(`match-events-${selectedMatchForGoals.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }))
    return () => window.cancelAnimationFrame(frame)
  }, [selectedMatchForGoals])
  const [goalForm, setGoalForm] = useState({
    player_name: "",
    team_name: "",
    minute: "",
    goal_type: "regular" as "regular" | "penalty" | "own_goal",
  })
  const [cardForm, setCardForm] = useState({
    player_name: "",
    team_name: "",
    minute: "",
    card_type: "yellow" as "yellow" | "red" | "yellow_red",
  })

  // Lion of the Match state
  const [selectedMatchForVoting, setSelectedMatchForVoting] = useState<Match | null>(null)
  const [matchVoting, setMatchVoting] = useState<MatchVoting | null>(null)
  const [votingCandidates, setVotingCandidates] = useState<VotingCandidate[]>([])
  const [championshipVotings, setChampionshipVotings] = useState<MatchVoting[]>([])
  const [hideCompletedVotings, setHideCompletedVotings] = useState(false)
  const [showOnlyVotingsWithBroadcast, setShowOnlyVotingsWithBroadcast] = useState(false)
  const [candidateForm, setCandidateForm] = useState({
    player_name: "",
    team_name: "",
  })
  const [votingTimeForm, setVotingTimeForm] = useState({
    start_time: "",
    end_time: "",
  })
  const [editingCandidateId, setEditingCandidateId] = useState<number | null>(null)
  const [editingCandidateName, setEditingCandidateName] = useState("")


  const currentChampionship = championships.find((c) => c.id === currentChampionshipId)
  const posterMatches = posterTarget?.championshipId === currentChampionshipId && currentChampionship
    ? matches.filter((match) => match.championship_id === currentChampionshipId && posterTarget.matchIds.includes(match.id))
    : []

  const [collapsedAdminRounds, setCollapsedAdminRounds] = useState<Record<string, boolean>>({})

  // Analytics & Logs states
  const [analyticsSummary, setAnalyticsSummary] = useState<AnalyticsSummary>({
    totalPageViews: 0,
    totalPageViewsDisplay: "0",
    uniqueSessions: 0,
    avgDurationSeconds: 0,
    totalActiveSeconds: 0,
    viewsPerSession: 0,
    tabBreakdown: [],
  })
  const [analyticsPeriod, setAnalyticsPeriod] = useState<AnalyticsPeriod>("24h")
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsError, setAnalyticsError] = useState<string | null>(null)
  const [analyticsUpdatedAt, setAnalyticsUpdatedAt] = useState<Date | null>(null)
  const [organizerLogs, setOrganizerLogs] = useState<OrganizerLog[]>([])
  const [logsSearchTerm, setLogsSearchTerm] = useState("")
  const [logsFilterOrganizer, setLogsFilterOrganizer] = useState("all")

  const sortedChampionships = useMemo(() => sortChampionships(championships), [championships])
  const sortedMatches = useMemo(
    () => [...matches].sort((a, b) => (b.round || 0) - (a.round || 0)),
    [matches]
  )
  const adminMatchRounds = useMemo(
    () => [...new Set(sortedMatches.map((m) => m.round))].sort((a, b) => b - a),
    [sortedMatches]
  )
  const votingByMatchId = useMemo(
    () => new Map(championshipVotings.map((voting) => [voting.match_id, voting])),
    [championshipVotings]
  )
  const filteredVotingMatches = useMemo(() => {
    const now = new Date()

    return matches.filter((match) => {
      if (showOnlyVotingsWithBroadcast && !normalizeYouTubeUrl(match.youtube_url)) return false
      if (!hideCompletedVotings) return true

      const voting = votingByMatchId.get(match.id)
      if (!voting || voting.is_active) return true

      const endTime = parseStoredUtcDateTime(voting.end_time)
      return Boolean(endTime && endTime > now)
    })
  }, [hideCompletedVotings, matches, showOnlyVotingsWithBroadcast, votingByMatchId])

  const revealEditForm = useCallback((form: HTMLFormElement | null) => {
    if (!form) return

    requestAnimationFrame(() => {
      form.scrollIntoView({ behavior: "smooth", block: "start" })
      form
        .querySelector<HTMLElement>('input:not([type="hidden"]), textarea, button:not([disabled])')
        ?.focus({ preventScroll: true })
    })
  }, [])

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true)
    setAnalyticsError(null)
    try {
      const summary = await getAnalyticsSummary(analyticsPeriod)
      setAnalyticsSummary(summary)
      setAnalyticsUpdatedAt(new Date())
    } catch (error) {
      console.error("Error loading analytics:", error)
      setAnalyticsError("Не вдалося завантажити аналітику. Перевірте з’єднання та повторіть спробу.")
    } finally {
      setAnalyticsLoading(false)
    }
  }, [analyticsPeriod])

  useEffect(() => {
    if (!isMainAdmin || visibleAdminTab !== "analytics") return
    const loadId = window.setTimeout(() => void loadAnalytics(), 0)
    return () => window.clearTimeout(loadId)
  }, [isMainAdmin, loadAnalytics, visibleAdminTab])

  const loadAuxiliaryData = useCallback(async (tab: string) => {
    if (tab === "organizers" && isMainAdmin) setOrganizers(await getOrganizers())
    if (tab === "shop") setProducts(await getProducts())
    if (tab === "logs" && isMainAdmin) setOrganizerLogs(await getOrganizerLogs())
  }, [isMainAdmin])
  useEffect(() => {
    adminTabRef.current = visibleAdminTab
    const timer = window.setTimeout(() => void loadAuxiliaryData(visibleAdminTab).catch((error) => console.error("Error loading admin module", error)), 0)
    return () => window.clearTimeout(timer)
  }, [visibleAdminTab, loadAuxiliaryData])

  const loadData = useCallback(async () => {
    try {
      const championshipsData = await getChampionships()
      const filteredChampionships = isMainAdmin || allowedChampionshipIds === "all"
        ? championshipsData
        : championshipsData.filter((c) => Array.isArray(allowedChampionshipIds) && allowedChampionshipIds.includes(c.id))

      setChampionships(filteredChampionships)


      if (currentChampionshipId && currentChampionshipId > 0) {
        const [teamsData, matchesData, playersResult, votingsData] = await Promise.all([
          getTeams(currentChampionshipId),
          getMatches(currentChampionshipId, includeTelegram),
          getPlayers(currentChampionshipId)
            .then((data) => ({ data, failed: false }))
            .catch((error: unknown) => {
              console.error("Error loading player statistics:", error)
              return { data: [] as Player[], failed: true }
            }),
          getChampionshipVotings(currentChampionshipId),
        ])
        setTeams(teamsData)
        setMatches([...matchesData].sort((a, b) => (b.round || 0) - (a.round || 0)))
        setPlayers(playersResult.data)
        setPlayerStatsLoadFailed(playersResult.failed)
        setChampionshipVotings(votingsData)
      } else {
        setTeams([])
        setMatches([])
        setPlayers([])
        setPlayerStatsLoadFailed(false)
        setChampionshipVotings([])
      }
      await loadAuxiliaryData(adminTabRef.current)
    } catch (error) {
      console.error("Error loading data:", error)
    }
  }, [allowedChampionshipIds, currentChampionshipId, includeTelegram, isMainAdmin, loadAuxiliaryData])

  useEffect(() => {
    const loadId = window.setTimeout(() => void loadData(), 0)
    return () => window.clearTimeout(loadId)
  }, [loadData])

  // Championship handlers
  const handleChampionshipSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      if (editingChampionship) {
        await updateChampionship(editingChampionship.id, championshipForm)
        setEditingChampionship(null)
      } else {
        const newChampionship = await addChampionship(championshipForm)
        onChampionshipChange(newChampionship.id)
      }
      setChampionshipForm({ name: "", season: "", is_active: false, tournament_type: "league" })
      await loadData()
      onDataChange?.()
    } catch (error) {
      console.error("Error saving championship:", error)
    }
    setLoading(false)
  }

  const handleDeleteChampionship = async (id: number) => {
    if (confirm("Ви впевнені, що хочете видалити цей чемпіонат? Це також видалить всі команди, матчі та гравців.")) {
      try {
        await deleteChampionship(id)
        await loadData()
        onDataChange?.()
        if (id === currentChampionshipId && championships.length > 1) {
          const remainingChampionships = championships.filter((c) => c.id !== id)
          if (remainingChampionships.length > 0) {
            onChampionshipChange(remainingChampionships[0].id)
          } else {
            onChampionshipChange(0)
          }
        }
      } catch (error) {
        console.error("Error deleting championship:", error)
      }
    }
  }

  // Organizer handlers
  const handleOrganizerSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setOrganizerNotice(null)
    if (!organizerForm.name.trim() || !organizerForm.email.trim()) {
      setOrganizerNotice({ type: "error", text: "Вкажіть ім’я та email організатора." })
      return
    }
    setLoading(true)
    try {
      if (editingOrganizer) {
        await updateOrganizer(editingOrganizer.user_id, organizerForm)
        setEditingOrganizer(null)
      } else {
        await addOrganizer(organizerForm)
        setOrganizerNotice({ type: "success", text: "Запрошення надіслано. Організатор зможе створити пароль за посиланням у листі." })
      }
      if (editingOrganizer) setOrganizerNotice({ type: "success", text: "Доступ організатора оновлено." })
      setOrganizerForm({ name: "", email: "", championship_ids: [] })
      await loadData()
      onDataChange?.()
    } catch (error) {
      console.error("Error saving organizer:", error)
      setOrganizerNotice({ type: "error", text: `Помилка: ${getErrorMessage(error)}` })
    }
    setLoading(false)
  }

  const handleDeleteOrganizer = async (userId: string) => {
    if (confirm("Видалити організатора та повністю закрити його доступ до адмін-панелі?")) {
      try {
        await deleteOrganizer(userId)
        await loadData()
        onDataChange?.()
      } catch (error) {
        console.error("Error deleting organizer:", error)
      }
    }
  }

  const toggleOrganizerChampionship = (champId: number) => {
    setOrganizerForm((prev) => {
      const exists = prev.championship_ids.includes(champId)
      return {
        ...prev,
        championship_ids: exists
          ? prev.championship_ids.filter((id) => id !== champId)
          : [...prev.championship_ids, champId],
      }
    })
  }

  // Product handlers
  const handleProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!productForm.title.trim() || !productForm.price) {
      alert("Вкажіть назву та ціну товару")
      return
    }

    const imageArray = productForm.images
      .split(/[\n,]+/)
      .map((url) => url.trim())
      .filter((url) => url.length > 0)

    const isOfficial = isMainAdmin ? productForm.is_official : false
    const isApproved = isMainAdmin ? true : false
    const author = isMainAdmin
      ? (productForm.author_name.trim() || (isOfficial ? "KS LIGA" : "Адміністратор"))
      : (organizerName || "Організатор")

    const rawInstagram = productForm.instagram_url.trim()
    let formattedInstagram = rawInstagram
    if (formattedInstagram.startsWith("@")) {
      formattedInstagram = `https://www.instagram.com/${formattedInstagram.substring(1)}/`
    } else if (formattedInstagram && !formattedInstagram.startsWith("http://") && !formattedInstagram.startsWith("https://")) {
      formattedInstagram = `https://www.instagram.com/${formattedInstagram}/`
    }

    const payload: Omit<Product, "id" | "created_at"> = {
      title: productForm.title.trim(),
      description: productForm.description.trim(),
      price: parseFloat(productForm.price) || 0,
      old_price: productForm.old_price ? parseFloat(productForm.old_price) || null : null,
      images: imageArray.length > 0 ? imageArray : ["https://images.unsplash.com/photo-1614632537197-38a17061c2bd?w=800&auto=format&fit=crop&q=80"],
      badge: productForm.badge.trim() || null,
      instagram_url: formattedInstagram || "https://www.instagram.com/ks_fan.shop/",
      is_available: productForm.is_available,
      is_official: isOfficial,
      is_approved: isApproved,
      author_name: author,
    }

    setLoading(true)
    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, payload)
        await logOrganizerAction(organizerName || "Адміністратор", "edit_product", `Оновлено позицію/оголошення: ${productForm.title.trim()}`)
        setEditingProduct(null)
      } else {
        await addProduct(payload)
        if (isMainAdmin) {
          await logOrganizerAction(organizerName || "Адміністратор", "add_product", `Додано нову позицію: ${productForm.title.trim()}`)
        } else {
          await logOrganizerAction(organizerName || "Організатор", "add_announcement", `Подано нове оголошення на затвердження: ${productForm.title.trim()}`)
          alert("Дякуємо! Ваше оголошення успішно відправлено на перевірку головному адміністратору. Воно з'явиться на сайті одразу після затвердження.")
        }
      }
      setProductForm({
        title: "",
        description: "",
        price: "",
        old_price: "",
        images: "",
        badge: "ХІТ",
        instagram_url: "https://www.instagram.com/ks_fan.shop/",
        is_available: true,
        is_official: true,
        author_name: "",
      })
      await loadData()
      onDataChange?.()
    } catch (error) {
      console.error("Error saving product:", error)
      alert(`Помилка: ${getErrorMessage(error)}`)
    }
    setLoading(false)
  }

  const handleApproveProduct = async (product: Product) => {
    try {
      setLoading(true)
      await updateProduct(product.id, { is_approved: true })
      await logOrganizerAction(organizerName || "Адміністратор", "approve_announcement", `Затверджено оголошення: ${product.title}`)
      await loadData()
      onDataChange?.()
    } catch (error) {
      console.error("Error approving announcement:", error)
      alert("Помилка при затвердженні: " + getErrorMessage(error))
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteProduct = async (id: number) => {
    if (confirm("Ви впевнені, що хочете видалити цей товар з KS Shop?")) {
      try {
        await deleteProduct(id)
        await loadData()
        onDataChange?.()
      } catch (error) {
        console.error("Error deleting product:", error)
      }
    }
  }

  const handleToggleProductAvailability = async (product: Product) => {
    try {
      await updateProduct(product.id, { is_available: !product.is_available })
      await loadData()
      onDataChange?.()
    } catch (error) {
      console.error("Error toggling product availability:", error)
    }
  }

  const handleMoveChampionship = async (championshipId: number, direction: "up" | "down") => {
    const sorted = sortChampionships(championships)
    const index = sorted.findIndex((c) => c.id === championshipId)
    if (index === -1) return
    if (direction === "up" && index === 0) return
    if (direction === "down" && index === sorted.length - 1) return

    const targetIndex = direction === "up" ? index - 1 : index + 1
    const newSorted = [...sorted]
    const temp = newSorted[index]
    newSorted[index] = newSorted[targetIndex]
    newSorted[targetIndex] = temp

    const reordered = newSorted.map((item, i) => ({
      ...item,
      sort_order: i + 1,
    }))

    setChampionships(reordered)
    try {
      await updateChampionshipsOrder(reordered)
    } catch (error) {
      console.error("Error reordering championships:", error)
    }
  }

  // Logs handlers
  const handleClearLogs = async () => {
    if (confirm("Ви впевнені, що хочете повністю очистити журнал дій організаторів?")) {
      try {
        setLoading(true)
        await clearOrganizerLogs()
        setOrganizerLogs([])
        await logOrganizerAction(organizerName || "Адміністратор", "clear_logs", "Журнал дій організаторів було очищено")
        const updated = await getOrganizerLogs()
        setOrganizerLogs(updated)
      } catch (error) {
        console.error("Error clearing logs:", error)
        alert("Помилка при очищенні журналу: " + getErrorMessage(error))
      } finally {
        setLoading(false)
      }
    }
  }

  // Team handlers
  const handleTeamSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentChampionshipId || currentChampionshipId === 0 || championships.length === 0) {
      alert("Спочатку створіть чемпіонат")
      return
    }

    setLoading(true)
    try {
      const rosterArray = normalizeRoster(teamForm.roster_text.split("\n"))

      const teamData = {
        name: teamForm.name.trim(),
        logo: teamForm.logo.trim() || undefined,
        city: teamForm.city.trim() || undefined,
        roster: rosterArray,
        championship_id: currentChampionshipId,
      }

      if (!teamData.name) {
        throw new Error("Вкажіть назву команди.")
      }
      if (teams.some((team) => team.championship_id === currentChampionshipId
        && team.id !== editingTeam?.id && team.name === teamData.name)) {
        throw new Error("Команда з такою назвою вже є в цьому турнірі. Відредагуйте наявну команду.")
      }

      if (editingTeam) {
        await updateTeam(editingTeam.id, teamData, editingTeam.name)
        await logOrganizerAction(organizerName || "Адміністратор", "update_team", `Оновлено команду "${teamForm.name}"${teamForm.city ? ` (${teamForm.city})` : ""}`)
        setEditingTeam(null)
      } else {
        await addTeam(teamData)
        await logOrganizerAction(organizerName || "Адміністратор", "create_team", `Створено команду "${teamForm.name}"${teamForm.city ? ` (${teamForm.city})` : ""}`)
      }
      setTeamForm({ name: "", logo: "", city: "", roster_text: "" })
      await loadData()
      onDataChange?.()
    } catch (error) {
      console.error("Error saving team:", error)
      const message = getErrorMessage(error)
      alert("Помилка при збереженні команди: " + (
        message.includes("teams_championship_id_name_key")
          ? "Команда з такою назвою вже є в цьому турнірі. Відредагуйте наявну команду."
          : message
      ))
    }
    setLoading(false)
  }

  const handleDeleteTeam = async (id: number) => {
    if (confirm("Ви впевнені, що хочете видалити цю команду?")) {
      try {
        await deleteTeam(id)
        await logOrganizerAction(organizerName || "Адміністратор", "delete_team", `Видалено команду ID #${id}`)
        await loadData()
        onDataChange?.()
      } catch (error) {
        console.error("Error deleting team:", error)
      }
    }
  }

  // Match handlers
  const handleMatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentChampionshipId || currentChampionshipId === 0 || championships.length === 0) {
      alert("Спочатку створіть чемпіонат")
      return
    }

    if (matchForm.home_team === matchForm.away_team) {
      alert("Команда не може грати сама з собою!")
      return
    }

    const matchTime = formatTime(matchForm.match_time)
    if (matchTime && !parseDateTimeInTimeZone(`${matchForm.date}T${matchTime}`)) {
      alert("Вкажіть коректні дату й час матчу за Києвом. Цей час може не існувати через переведення годинника.")
      return
    }

    const rawYouTubeUrl = matchForm.youtube_url.trim()
    const youtubeUrl = rawYouTubeUrl ? normalizeYouTubeUrl(rawYouTubeUrl) : null
    if (rawYouTubeUrl && !youtubeUrl) {
      alert("Вкажіть коректне посилання YouTube: youtube.com/watch, youtu.be, youtube.com/live або youtube.com/embed.")
      return
    }
    if (canScheduleTelegram && youtubeUrl && telegramLeadMinutes !== null && (!matchTime || !validTelegramLead)) {
      alert("Вкажіть час матчу й коректний інтервал для анонсу від однієї хвилини.")
      return
    }
    if (telegramAccess?.canPublish && !matchForm.is_technical_defeat && matchForm.is_finished &&
        (matchForm.home_score === "" || matchForm.away_score === "")) {
      alert("Вкажіть рахунок перед збереженням завершеного матчу.")
      return
    }

    setLoading(true)
    try {
      const matchData = {
        round: matchForm.round,
        date: matchForm.date,
        home_team: matchForm.home_team,
        away_team: matchForm.away_team,
        home_score:
          matchForm.is_finished && matchForm.home_score !== ""
            ? Number.parseInt(matchForm.home_score)
            : null,
        away_score:
          matchForm.is_finished && matchForm.away_score !== ""
            ? Number.parseInt(matchForm.away_score)
            : null,
        is_finished: matchForm.is_technical_defeat ? true : matchForm.is_finished,
        championship_id: currentChampionshipId,
        match_time: matchTime || undefined,
        youtube_url: youtubeUrl,
        ...(canScheduleTelegram ? { telegram_announce_minutes: youtubeUrl ? telegramLeadMinutes : null } : {}),
        cup_stage: currentChampionship?.tournament_type === "cup" ? (matchForm.cup_stage || undefined) : undefined,
        is_technical_defeat: matchForm.is_technical_defeat || undefined,
        technical_winner: matchForm.is_technical_defeat ? (matchForm.technical_winner || undefined) : undefined,
        penalty_home:
          matchForm.finished_after_penalties && matchForm.penalty_home ? Number.parseInt(matchForm.penalty_home) : null,
        penalty_away:
          matchForm.finished_after_penalties && matchForm.penalty_away ? Number.parseInt(matchForm.penalty_away) : null,
        penalty_winner: matchForm.finished_after_penalties ? (matchForm.penalty_winner || undefined) : undefined,
      }

      const savedMatch = editingMatch ? await updateMatch(editingMatch.id, matchData) : await addMatch(matchData)
      const newlyFinished = savedMatch.is_finished && !savedMatch.is_technical_defeat && !editingMatch?.is_finished
      if (editingMatch) {
        await logOrganizerAction(organizerName || "Адміністратор", "update_match", `Оновлено матч: ${matchForm.home_team} — ${matchForm.away_team} (Тур ${matchForm.round})`)
        setEditingMatch(null)
      } else {
        await logOrganizerAction(organizerName || "Адміністратор", "create_match", `Створено матч: ${matchForm.home_team} — ${matchForm.away_team} (Тур ${matchForm.round})`)
      }

      setMatchForm({
        round: 1,
        date: "",
        home_team: "",
        away_team: "",
        home_score: "",
        away_score: "",
        is_finished: false,
        match_time: "",
        youtube_url: "",
        telegram_announce_hours: "",
        cup_stage: "",
        is_technical_defeat: false,
        technical_winner: "",
        penalty_home: "",
        penalty_away: "",
        penalty_winner: "",
        finished_after_penalties: false,
      })
      await loadData()
      onDataChange?.()
      if (newlyFinished) {
        setCollapsedAdminRounds(previous => ({ ...previous, [`${savedMatch.championship_id}:${savedMatch.round}`]: false }))
        setSelectedMatchForGoals(savedMatch)
        setSelectedMatchForVoting(null)
        setMatchGoals([])
        setMatchCards([])
        setGoalForm({ player_name: "", team_name: savedMatch.home_team, minute: "", goal_type: "regular" })
        setCardForm({ player_name: "", team_name: savedMatch.home_team, minute: "", card_type: "yellow" })
        await loadMatchEvents(savedMatch.id)
      }
    } catch (error) {
      console.error("Error saving match:", error)
      alert("Помилка при збереженні матчу: " + getErrorMessage(error))
    }
    setLoading(false)
  }

  const handleDeleteMatch = async (plan: MatchDeletionPlan, includeDependents: boolean) => {
    await deleteMatch(plan.match.id, { token: plan.token, includeDependents })
    const ids = new Set([plan.match.id, ...(includeDependents ? plan.dependents.map((match) => match.id) : [])])
    setMatches((previous) => previous.filter((match) => !ids.has(match.id)))
    await logOrganizerAction(organizerName || "Адміністратор", "delete_match", `Видалено матч ID #${plan.match.id}${includeDependents ? ` і залежні матчі: ${plan.dependents.map((match) => match.id).join(", ")}` : ""}`).catch((error) => console.warn("Match deleted; audit refresh failed", error))
    await loadData()
    onDataChange?.()
  }

  // Match events (goals and cards) handlers
  const loadMatchEvents = async (matchId: number) => {
    const request = ++matchEventsRequestRef.current
    setMatchEventsLoading(true)
    try {
      const [goals, cards] = await Promise.all([getMatchGoals(matchId, true), getMatchCards(matchId, true)])
      if (request !== matchEventsRequestRef.current) return
      setMatchGoals(goals)
      setMatchCards(cards)
      setMatchEventsError(false)
    } catch (error) {
      console.error("Error loading match events:", error)
      if (request === matchEventsRequestRef.current) setMatchEventsError(true)
    } finally {
      if (request === matchEventsRequestRef.current) setMatchEventsLoading(false)
    }
  }

  const handleAddMatchGoal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedMatchForGoals || loading) return

    setLoading(true)
    try {
      validateEventPlayer(goalForm)
      await addMatchGoal({
        match_id: selectedMatchForGoals.id,
        player_name: resolveEventPlayerName(goalForm.team_name, goalForm.player_name),
        team_name: goalForm.team_name,
        minute: goalForm.minute ? Number(goalForm.minute) : undefined,
        goal_type: goalForm.goal_type,
      })
      await logOrganizerAction(organizerName || "Адміністратор", "add_goal", `Додано гол: ${goalForm.player_name} (${goalForm.team_name}${goalForm.minute ? `, ${goalForm.minute}'` : ""})`)

      setGoalForm({
        player_name: "",
        team_name: selectedMatchForGoals.home_team,
        minute: "",
        goal_type: "regular",
      })
      await loadMatchEvents(selectedMatchForGoals.id)
      await refreshPlayerStatistics()
    } catch (error) {
      console.error("Error adding match goal:", error)
      alert("Помилка при додаванні голу: " + getErrorMessage(error))
    }
    setLoading(false)
  }

  const handleDeleteMatchGoal = async (goalId: number) => {
    if (loading) return
    if (confirm("Ви впевнені, що хочете видалити цей гол?")) {
      setLoading(true)
      try {
        await deleteMatchGoal(goalId)
        await logOrganizerAction(organizerName || "Адміністратор", "delete_goal", `Видалено гол ID #${goalId}`)
        if (selectedMatchForGoals) {
          await loadMatchEvents(selectedMatchForGoals.id)
        }
        await refreshPlayerStatistics()
      } catch (error) {
        console.error("Error deleting match goal:", error)
        alert("Помилка при видаленні гола: " + getErrorMessage(error))
      } finally {
        setLoading(false)
      }
    }
  }

  const handleAddMatchCard = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedMatchForGoals || loading) return

    setLoading(true)
    try {
      validateEventPlayer(cardForm)
      await addMatchCard({
        match_id: selectedMatchForGoals.id,
        player_name: resolveEventPlayerName(cardForm.team_name, cardForm.player_name),
        team_name: cardForm.team_name,
        minute: cardForm.minute ? Number(cardForm.minute) : undefined,
        card_type: cardForm.card_type,
      })
      await logOrganizerAction(organizerName || "Адміністратор", "add_card", `Додано картку (${cardForm.card_type === "yellow" ? "жовта" : "червона"}): ${cardForm.player_name} (${cardForm.team_name}${cardForm.minute ? `, ${cardForm.minute}'` : ""})`)

      setCardForm({
        player_name: "",
        team_name: selectedMatchForGoals.home_team,
        minute: "",
        card_type: "yellow",
      })
      await loadMatchEvents(selectedMatchForGoals.id)
      await refreshPlayerStatistics()
    } catch (error) {
      console.error("Error adding match card:", error)
      alert("Помилка при додаванні картки: " + getErrorMessage(error))
    }
    setLoading(false)
  }

  const handleDeleteMatchCard = async (cardId: number) => {
    if (loading) return
    if (confirm("Ви впевнені, що хочете видалити цю картку?")) {
      setLoading(true)
      try {
        await deleteMatchCard(cardId)
        await logOrganizerAction(organizerName || "Адміністратор", "delete_card", `Видалено картку ID #${cardId}`)
        if (selectedMatchForGoals) {
          await loadMatchEvents(selectedMatchForGoals.id)
        }
        await refreshPlayerStatistics()
      } catch (error) {
        console.error("Error deleting match card:", error)
        alert("Помилка при видаленні картки: " + getErrorMessage(error))
      } finally {
        setLoading(false)
      }
    }
  }

  const updateChampionshipVotingsList = (updatedVoting: MatchVoting) => {
    setChampionshipVotings((prev) => {
      const exists = prev.some((v) => v.match_id === updatedVoting.match_id)
      if (exists) {
        return prev.map((v) => v.match_id === updatedVoting.match_id ? updatedVoting : v)
      } else {
        return [...prev, updatedVoting]
      }
    })
  }

  const applyPreset = (preset: "match24" | "match48" | "now24" | "now48" | "clear", targetMatch: Match | null) => {
    if (!targetMatch) return

    if (preset === "clear") {
      setVotingTimeForm({ start_time: "", end_time: "" })
      return
    }

    let startDate = new Date()
    if (preset.startsWith("match")) {
      const matchTime = targetMatch.match_time?.slice(0, 5) || "12:00"
      const matchStart = parseDateTimeInTimeZone(`${targetMatch.date}T${matchTime}`)
      const parsedMatchStart = parseStoredUtcDateTime(matchStart)
      if (parsedMatchStart) startDate = parsedMatchStart
    }

    const hours = preset.endsWith("24") ? 24 : 48
    const endDate = new Date(startDate.getTime() + hours * 60 * 60 * 1000)

    setVotingTimeForm({
      start_time: formatDateTimeForTimeZoneInput(startDate.toISOString()),
      end_time: formatDateTimeForTimeZoneInput(endDate.toISOString()),
    })
  }

  const parseVotingSchedule = () => {
    const startTime = votingTimeForm.start_time
      ? parseDateTimeInTimeZone(votingTimeForm.start_time)
      : null
    const endTime = votingTimeForm.end_time
      ? parseDateTimeInTimeZone(votingTimeForm.end_time)
      : null

    if ((votingTimeForm.start_time && !startTime) || (votingTimeForm.end_time && !endTime)) {
      throw new Error("Вкажіть коректні дату й час за київським часовим поясом.")
    }
    if (startTime && endTime && Date.parse(startTime) >= Date.parse(endTime)) {
      throw new Error("Час завершення має бути пізніше за час початку.")
    }

    return { startTime, endTime }
  }

  // Lion of the Match handlers
  const loadMatchVoting = async (matchId: number) => {
    try {
      const [votingData, candidatesData] = await Promise.all([
        getMatchVoting(matchId),
        getVotingCandidates(matchId),
      ])
      setMatchVoting(votingData)
      setVotingCandidates(candidatesData)

      if (votingData) {
        setVotingTimeForm({
          start_time: formatDateTimeForTimeZoneInput(votingData.start_time),
          end_time: formatDateTimeForTimeZoneInput(votingData.end_time),
        })
      } else {
        setVotingTimeForm({
          start_time: "",
          end_time: "",
        })
      }
    } catch (error) {
      console.error("Error loading match voting info:", error)
    }
  }

  const handleVotingTimeSubmit = async (e: React.FormEvent) => {
    if (!selectedMatchForVoting) return

    e.preventDefault()
    setLoading(true)
    try {
      const { startTime, endTime } = parseVotingSchedule()
      let updated = await createOrUpdateVoting(
        selectedMatchForVoting.id,
        startTime,
        endTime
      )

      if ((startTime || endTime) && !updated.is_active) {
        updated = await setVotingActiveState(selectedMatchForVoting.id, true)
      }

      setMatchVoting(updated)
      updateChampionshipVotingsList(updated)
      alert(
        startTime || endTime
          ? "Розклад збережено й голосування увімкнено. Воно автоматично відкриється та завершиться за вказаним часом."
          : "Параметри голосування успішно збережено!"
      )
    } catch (error) {
      console.error("Error saving voting configuration:", error)
      alert("Помилка збереження голосування: " + getErrorMessage(error))
    }
    setLoading(false)
  }

  const handleToggleVotingActiveState = async () => {
    if (!selectedMatchForVoting) return

    setLoading(true)
    try {
      const nextState = !matchVoting?.is_active
      if (!matchVoting) {
        const { startTime, endTime } = parseVotingSchedule()
        const created = await createOrUpdateVoting(selectedMatchForVoting.id, startTime, endTime)
        updateChampionshipVotingsList(created)
      }

      const updated = await setVotingActiveState(selectedMatchForVoting.id, nextState)
      setMatchVoting(updated)
      updateChampionshipVotingsList(updated)
    } catch (error) {
      console.error("Error toggling voting state:", error)
      alert("Помилка активації/деактивації голосування: " + getErrorMessage(error))
    }
    setLoading(false)
  }

  const handleAddCandidateSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedMatchForVoting) return

    setLoading(true)
    try {
      if (!matchVoting) {
        const defaultVoting = await createOrUpdateVoting(selectedMatchForVoting.id, null, null)
        setMatchVoting(defaultVoting)
      }

      const newCandidate = await addVotingCandidate(
        selectedMatchForVoting.id,
        candidateForm.player_name,
        candidateForm.team_name
      )

      setVotingCandidates([...votingCandidates, newCandidate])
      setCandidateForm({
        ...candidateForm,
        player_name: "",
      })
    } catch (error) {
      console.error("Error adding candidate:", error)
      alert("Помилка додавання гравця: " + getErrorMessage(error))
    }
    setLoading(false)
  }

  const handleDeleteCandidate = async (candidateId: number) => {
    if (confirm("Ви впевнені, що хочете видалити цього гравця зі списку голосування?")) {
      try {
        await deleteVotingCandidate(candidateId)
        setVotingCandidates(votingCandidates.filter((c) => c.id !== candidateId))
      } catch (error) {
        console.error("Error deleting candidate:", error)
      }
    }
  }

  const handleToggleCandidateVisibility = async (candidateId: number, currentIsHidden: boolean) => {
    try {
      const updated = await toggleVotingCandidateVisibility(candidateId, !currentIsHidden)
      setVotingCandidates(
        votingCandidates.map((c) => (c.id === candidateId ? updated : c))
      )
    } catch (error) {
      console.error("Error toggling candidate visibility:", error)
      alert("Помилка зміни видимості кандидата")
    }
  }

  const handleImportRosterCandidates = async () => {
    if (!selectedMatchForVoting) return
    const homeTeamObj = teams.find(
      (t) => t.name.trim().toLowerCase() === selectedMatchForVoting.home_team.trim().toLowerCase()
    )
    const awayTeamObj = teams.find(
      (t) => t.name.trim().toLowerCase() === selectedMatchForVoting.away_team.trim().toLowerCase()
    )

    const homeRoster = homeTeamObj?.roster || []
    const awayRoster = awayTeamObj?.roster || []

    if (homeRoster.length === 0 && awayRoster.length === 0) {
      alert(`У складах команд "${selectedMatchForVoting.home_team}" та "${selectedMatchForVoting.away_team}" немає доданих гравців. Додайте склади у вкладці "Команди"!`)
      return
    }

    setLoading(true)
    let addedCount = 0
    try {
      for (const playerName of homeRoster) {
        const exists = votingCandidates.some(
          (c) => c.team_name === selectedMatchForVoting.home_team && c.player_name.trim().toLowerCase() === playerName.trim().toLowerCase()
        )
        if (!exists) {
          await addVotingCandidate(selectedMatchForVoting.id, playerName, selectedMatchForVoting.home_team)
          addedCount++
        }
      }
      for (const playerName of awayRoster) {
        const exists = votingCandidates.some(
          (c) => c.team_name === selectedMatchForVoting.away_team && c.player_name.trim().toLowerCase() === playerName.trim().toLowerCase()
        )
        if (!exists) {
          await addVotingCandidate(selectedMatchForVoting.id, playerName, selectedMatchForVoting.away_team)
          addedCount++
        }
      }
      await loadMatchVoting(selectedMatchForVoting.id)
      alert(`Успішно додано ${addedCount} нових гравців зі складів команд!`)
    } catch (error) {
      console.error("Error importing roster candidates:", error)
      alert("Помилка імпорту складів: " + getErrorMessage(error))
    } finally {
      setLoading(false)
    }
  }

  const handleStartEditCandidate = (candidate: VotingCandidate) => {
    setEditingCandidateId(candidate.id)
    setEditingCandidateName(candidate.player_name)
  }

  const handleSaveEditCandidate = async () => {
    if (!editingCandidateId) return

    setLoading(true)
    try {
      const updated = await updateVotingCandidate(editingCandidateId, editingCandidateName)
      setVotingCandidates(
        votingCandidates.map((c) => (c.id === editingCandidateId ? updated : c))
      )
      setEditingCandidateId(null)
      setEditingCandidateName("")
    } catch (error) {
      console.error("Error editing candidate:", error)
      alert("Помилка редагування гравця: " + getErrorMessage(error))
    }
    setLoading(false)
  }

  const refreshPlayerStatistics = async () => {
    try {
      setPlayers(await getPlayers(currentChampionshipId))
      setPlayerStatsLoadFailed(false)
    } catch (error) {
      console.error("Error refreshing player statistics:", error)
      setPlayers([])
      setPlayerStatsLoadFailed(true)
    }
    onDataChange?.()
  }

  const getEventPlayerNames = (teamName: string) => {
    const roster = teams.find((team) => team.name === teamName)?.roster
    return normalizeRoster(roster?.length ? roster : players.filter((player) => player.team === teamName).map((player) => player.name))
      .sort((a, b) => a.localeCompare(b, "uk"))
  }

  const handleQuickMatchEvent = async (match: Match, team: string, name: string, type: QuickEventType) => {
    if (!match.is_finished || match.is_technical_defeat) throw new Error("Спочатку завершіть матч.")
    if (![match.home_team, match.away_team].includes(team) || !getEventPlayerNames(team).includes(name)) {
      throw new Error("Оберіть гравця зі складу команди цього матчу.")
    }
    setLoading(true)
    try {
      if (type === "goal") await addMatchGoal({ match_id: match.id, player_name: name, team_name: team, goal_type: "regular" })
      else await addMatchCard({ match_id: match.id, player_name: name, team_name: team, card_type: type })
      await Promise.all([loadMatchEvents(match.id), refreshPlayerStatistics()])
      await logOrganizerAction(organizerName || "Адміністратор", type === "goal" ? "add_goal" : "add_card",
        `Подія матчу #${match.id}: ${name} (${team}), ${type === "goal" ? "гол" : type === "yellow" ? "жовта картка" : "червона картка"}`)
    } finally { setLoading(false) }
  }

  const resolveEventPlayerName = (teamName: string, name: string) => getEventPlayerNames(teamName)
    .find((candidate) => playerNameKey(candidate) === playerNameKey(name)) || normalizePlayerName(name)

  const validateEventPlayer = (event: { player_name: string; team_name: string; minute: string }) => {
    if (matchEventsLoading || matchEventsError) throw new Error("Спочатку завантажте актуальні події матчу.")
    const name = normalizePlayerName(event.player_name)
    if (!name || name.length > 255) throw new Error("Вкажіть ім’я гравця довжиною від 1 до 255 символів.")
    if (!selectedMatchForGoals || ![selectedMatchForGoals.home_team, selectedMatchForGoals.away_team].includes(event.team_name)) {
      throw new Error("Оберіть команду, яка бере участь у цьому матчі.")
    }
    const currentMatch = matches.find((match) => match.id === selectedMatchForGoals.id)
    if (!currentMatch?.is_finished || currentMatch.is_technical_defeat) throw new Error("Події можна вносити лише в завершений матч без технічної поразки.")
    if (!getEventPlayerNames(event.team_name).some(candidate => playerNameKey(candidate) === playerNameKey(name))) {
      throw new Error("Оберіть гравця зі списку. Якщо його немає, спочатку додайте до складу команди.")
    }
    if (event.minute && (!Number.isInteger(Number(event.minute)) || Number(event.minute) < 1 || Number(event.minute) > 120)) {
      throw new Error("Хвилина події має бути цілим числом від 1 до 120.")
    }
  }

  return (
    <div className="ks-admin-scope space-y-4 sm:space-y-6">
      {matchToDelete && <DeleteMatchDialog key={matchToDelete.id} match={matchToDelete} onDelete={handleDeleteMatch} onClose={() => setMatchToDelete(null)} />}
      {editingEvent && matches.find(match => match.id === editingEvent.event.match_id) && <MatchEventEditor
        key={`${editingEvent.kind}-${editingEvent.event.id}`}
        item={editingEvent}
        match={matches.find(match => match.id === editingEvent.event.match_id)!}
        namesForTeam={getEventPlayerNames}
        onClose={() => setEditingEvent(null)}
        onSaved={async () => {
          await Promise.all([loadMatchEvents(editingEvent.event.match_id), refreshPlayerStatistics()])
          await logOrganizerAction(organizerName || "Адміністратор", editingEvent.kind === "goal" ? "update_goal" : "update_card", `Відредаговано ${editingEvent.kind === "goal" ? "гол" : "картку"} #${editingEvent.event.id} у матчі #${editingEvent.event.match_id}`)
        }}
      />}
      {posterTarget && posterMatches.length > 0 && currentChampionship && (
        <PosterEditor
          key={`${posterTarget.championshipId}:${posterTarget.mode}:${posterTarget.matchIds.join(",")}`}
          mode={posterTarget.mode}
          matches={posterMatches}
          teams={teams.filter((team) => team.championship_id === currentChampionshipId)}
          championship={currentChampionship}
          onClose={() => setPosterTarget(null)}
        />
      )}
      {telegramMatchId !== null && <TelegramPostEditor key={telegramMatchId} matchId={telegramMatchId} onClose={() => setTelegramMatchId(null)} />}
      {/* Header */}
      <div className="glass-hero flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 sm:p-4 !rounded-[22px] text-white">
        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          {championships.length > 0 ? (
            <Select
              value={currentChampionshipId.toString()}
              onValueChange={(value) => onChampionshipChange(Number.parseInt(value))}
            >
              <SelectTrigger className="w-full sm:w-56 bg-white/10 border border-blue-400/30 text-white backdrop-blur-md hover:bg-white/20 transition-all rounded-xl h-11 text-xs sm:text-sm font-bold">
                <SelectValue placeholder="Оберіть чемпіонат" />
              </SelectTrigger>
              <SelectContent className="bg-slate-900/95 backdrop-blur-md border-blue-400/30 text-white">
                {sortedChampionships.map((championship) => (
                  <SelectItem
                    key={championship.id}
                    value={championship.id.toString()}
                    className="text-white hover:bg-slate-800/80 text-xs sm:text-sm font-medium py-2 cursor-pointer"
                  >
                    {championship.name} ({championship.season})
                    {championship.is_active ? " (Активний)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="text-xs text-blue-200">Немає створених чемпіонатів</div>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* Quick Refresh All Data Button */}
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              setLoading(true)
              await loadData()
              onDataChange?.()
              setLoading(false)
            }}
            disabled={loading}
            className="flex-1 sm:flex-initial bg-blue-600/20 hover:bg-blue-600/30 border border-blue-400/40 text-white text-xs font-bold h-11 px-3.5 rounded-xl transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
            title="Оновити всі дані та список"
          >
            <RotateCw className={`h-4 w-4 text-blue-400 shrink-0 ${loading ? "animate-spin" : ""}`} />
            <span>Оновити дані</span>
          </Button>

          <Button
            variant="outline"
            onClick={onLogout}
            className="flex-1 sm:flex-initial bg-red-600/20 hover:bg-red-600/30 border border-red-400/40 text-white text-xs font-bold h-11 px-3.5 rounded-xl transition-all active:scale-[0.98] cursor-pointer shrink-0"
          >
            Вийти
          </Button>
        </div>
      </div>

      <div className="admin-inline-note flex items-start gap-2" title={TOURNAMENT_TIME_ZONE}>
        <Clock className="h-4 w-4 shrink-0 mt-0.5" />
        <p>Усі дати й час в адмінпанелі — за Києвом. Формат часу: ГГ:ХХ, без секунд. На сайті відвідувачі бачать час у своєму часовому поясі.</p>
      </div>

      <Tabs value={visibleAdminTab} onValueChange={setActiveAdminTab} className="w-full">
        {/* Scrollable Mobile Tabs List */}
        <div className="overflow-x-auto scrollbar-none -mx-1 px-1 mb-5">
          <TabsList className="ios-segmented-control flex items-center gap-1.5 p-1.5 w-max bg-slate-100/90 border border-slate-200/80 rounded-2xl shadow-xs">
            <TabsTrigger
              value="championships"
              disabled={hasNoChampionships}
              className="ios-segment disabled:opacity-40 whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Турніри</span>
            </TabsTrigger>
            <TabsTrigger value="sponsors" disabled={hasNoChampionships || !currentChampionshipId} className="ios-segment whitespace-nowrap px-3.5 py-2.5 text-xs font-extrabold">Спонсори</TabsTrigger>
            {currentChampionship?.tournament_type === "cup" && <TabsTrigger value="cup-builder" disabled={hasNoChampionships} className="ios-segment whitespace-nowrap px-3.5 py-2.5 text-xs font-extrabold">Конструктор кубка</TabsTrigger>}
            <TabsTrigger
              value="teams"
              disabled={hasNoChampionships || !currentChampionshipId || currentChampionshipId === 0 || championships.length === 0}
              className="ios-segment disabled:opacity-40 whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Команди</span>
            </TabsTrigger>
            <TabsTrigger
              value="matches"
              disabled={hasNoChampionships || !currentChampionshipId || currentChampionshipId === 0 || championships.length === 0}
              className="ios-segment disabled:opacity-40 whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Матчі</span>
            </TabsTrigger>
            <TabsTrigger
              value="players"
              disabled={hasNoChampionships || !currentChampionshipId || currentChampionshipId === 0 || championships.length === 0}
              className="ios-segment disabled:opacity-40 whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer"
            >
              <Target className="h-3.5 w-3.5" />
              <span>Статистика гравців</span>
            </TabsTrigger>
            <TabsTrigger
              value="votings"
              disabled={hasNoChampionships || !currentChampionshipId || currentChampionshipId === 0 || championships.length === 0}
              className="ios-segment disabled:opacity-40 whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer"
            >
              <Star className="h-3.5 w-3.5 text-amber-500" />
              <span>Лев матчу</span>
            </TabsTrigger>
            {isMainAdmin && (
              <>
                <TabsTrigger value="analytics" className="ios-segment whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer">
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>Аналітика</span>
                </TabsTrigger>
                <TabsTrigger value="logs" className="ios-segment whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer">
                  <Activity className="h-3.5 w-3.5" />
                  <span>Логи дій</span>
                </TabsTrigger>
                <TabsTrigger value="organizers" className="ios-segment whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer">
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Організатори</span>
                </TabsTrigger>
                <TabsTrigger value="telegram" className="ios-segment whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer">
                  <Send className="h-4 w-4" aria-hidden="true" />
                  Telegram
                </TabsTrigger>
              </>
            )}

            <TabsTrigger value="shop" className="ios-segment relative whitespace-nowrap text-xs font-extrabold px-3.5 py-2.5 rounded-xl min-h-[40px] flex items-center gap-1.5 cursor-pointer">
              <ShoppingBag className="h-3.5 w-3.5 text-blue-600" />
              <span>{isMainAdmin ? "Магазин та Оголошення" : "Оголошення"}</span>
              {isMainAdmin && products.some((p) => p.is_approved === false) && (
                <span className="w-2 h-2 rounded-full bg-amber-500 absolute top-1 right-1 animate-pulse" />
              )}
            </TabsTrigger>

          </TabsList>
        </div>

        <TabsContent value="sponsors">{currentChampionshipId > 0 && <TournamentSponsorsModule key={currentChampionshipId} championshipId={currentChampionshipId} onDataChange={onDataChange} />}</TabsContent>
        {isMainAdmin && <TabsContent value="telegram"><TelegramSettingsPanel onSaved={() => { void refreshTelegramAccess() }} /></TabsContent>}
        <TabsContent value="cup-builder">{currentChampionship?.tournament_type === "cup" && <CupDesigner key={currentChampionshipId} championshipId={currentChampionshipId} championship={currentChampionship} teams={teams} onDataChange={() => { void loadData(); onDataChange?.() }} />}</TabsContent>
        <TabsContent value="championships" className="space-y-4">
          <form
            onSubmit={handleChampionshipSubmit}
            className="space-y-4 p-4 sm:p-6 bg-white border border-slate-200 rounded-xl shadow-sm"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Label htmlFor="championship-name" className="text-slate-700 font-semibold text-xs">
                  Назва чемпіонату
                </Label>
                <Input
                  id="championship-name"
                  value={championshipForm.name}
                  onChange={(e) => setChampionshipForm({ ...championshipForm, name: e.target.value })}
                  required
                  className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                />
              </div>
              <div>
                <Label htmlFor="championship-season" className="text-slate-700 font-semibold text-xs">
                  Сезон
                </Label>
                <Input
                  id="championship-season"
                  value={championshipForm.season}
                  onChange={(e) => setChampionshipForm({ ...championshipForm, season: e.target.value })}
                  required
                  className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                />
              </div>
              <div>
                <Label htmlFor="tournament-type" className="text-slate-700 font-semibold text-xs">
                  Тип турніру
                </Label>
                <Select
                  value={championshipForm.tournament_type}
                  onValueChange={(value) =>
                    setChampionshipForm({ ...championshipForm, tournament_type: value as "league" | "cup" })
                  }
                >
                  <SelectTrigger className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1">
                    <SelectValue placeholder="Оберіть тип" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-slate-200">
                    <SelectItem value="league" className="text-slate-900 hover:bg-slate-50">
                      Ліга
                    </SelectItem>
                    <SelectItem value="cup" className="text-slate-900 hover:bg-slate-50">
                      Кубок
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center space-x-2 pt-6">
                <input
                  type="checkbox"
                  id="is-active"
                  checked={championshipForm.is_active}
                  onChange={(e) => setChampionshipForm({ ...championshipForm, is_active: e.target.checked })}
                  className="w-4 h-4 text-slate-900 bg-slate-50 border-slate-200 rounded"
                />
                <Label htmlFor="is-active" className="text-slate-700 font-semibold text-xs">
                  Активний
                </Label>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-4">
              <Button
                type="submit"
                disabled={loading}
                className="bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-lg h-10 transition-colors px-6"
              >
                <Plus className="h-4 w-4 mr-2" />
                {editingChampionship ? "Оновити" : "Додати"} чемпіонат
              </Button>
              {editingChampionship && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingChampionship(null)
                    setChampionshipForm({ name: "", season: "", is_active: false, tournament_type: "league" })
                  }}
                  className="bg-slate-100 border border-slate-200 text-slate-900 hover:bg-slate-200 rounded-lg h-10 px-4"
                >
                  Скасувати
                </Button>
              )}
            </div>
          </form>

          <div className="space-y-3">
            {championships.length === 0 ? (
              <div className="text-center py-12 text-slate-500 bg-white border border-slate-200 rounded-xl">
                Немає створених чемпіонатів. Створіть перший чемпіонат вище.
              </div>
            ) : (
              sortedChampionships.map((championship, index, sortedArr) => (
                <div
                  key={championship.id}
                  className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-xl shadow-sm hover:border-slate-300 transition-all"
                >
                  <div className="flex-1">
                    <div className="font-bold text-slate-900 text-base flex items-center gap-2">
                      {championship.tournament_type === "league" ? (
                        <Trophy className="h-4 w-4 text-[#007AFF]" />
                      ) : (
                        <Crown className="h-4 w-4 text-[#007AFF]" />
                      )}
                      <span>{championship.name}</span>
                    </div>
                    <div className="text-xs text-slate-500 font-medium mt-1">
                      Сезон: {championship.season} | {championship.is_active ? "Активний" : "Неактивний"} |{" "}
                      {championship.tournament_type === "league" ? "Ліга" : "Кубок"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={index === 0}
                        onClick={() => handleMoveChampionship(championship.id, "up")}
                        title="Сунути вгору"
                        className="h-8 w-8 p-0 text-slate-600 hover:text-slate-900 hover:bg-slate-200 disabled:opacity-30"
                      >
                        <ChevronUp className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={index === sortedArr.length - 1}
                        onClick={() => handleMoveChampionship(championship.id, "down")}
                        title="Сунути вниз"
                        className="h-8 w-8 p-0 text-slate-600 hover:text-slate-900 hover:bg-slate-200 disabled:opacity-30"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingChampionship(championship)
                        setChampionshipForm({
                          name: championship.name,
                          season: championship.season,
                          is_active: championship.is_active,
                          tournament_type: championship.tournament_type,
                        })
                      }}
                      className="border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleDeleteChampionship(championship.id)}
                      className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 rounded-lg"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="teams" className="space-y-4">
          {!currentChampionshipId || currentChampionshipId === 0 || championships.length === 0 ? (
            <div className="text-center py-12 text-slate-500 bg-white border border-slate-200 rounded-xl">
              Спочатку створіть чемпіонат
            </div>
          ) : (
            <>
              <div className="bg-slate-100 p-4 rounded-xl mb-4 border border-slate-200 text-slate-900 text-xs sm:text-sm">
                <div>
                  <strong>Поточний чемпіонат:</strong> {championships.find((c) => c.id === currentChampionshipId)?.name}{" "}
                  ({championships.find((c) => c.id === currentChampionshipId)?.season})
                </div>
                <div className="text-slate-500 mt-1">
                  Команди будуть додані до цього чемпіонату
                </div>
              </div>
              <form
                ref={teamFormRef}
                onSubmit={handleTeamSubmit}
                className="scroll-mt-24 space-y-4 p-4 sm:scroll-mt-28 sm:p-6 bg-white border border-slate-200 rounded-xl shadow-sm"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="team-name" className="text-slate-700 font-semibold text-xs">
                      Назва команди *
                    </Label>
                    <Input
                      id="team-name"
                      value={teamForm.name}
                      onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                      required
                      placeholder="наприклад: ФК Динамо"
                      className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="team-city" className="text-slate-700 font-semibold text-xs">
                      Місто команди
                    </Label>
                    <Input
                      id="team-city"
                      value={teamForm.city}
                      onChange={(e) => setTeamForm({ ...teamForm, city: e.target.value })}
                      placeholder="наприклад: Київ"
                      className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="team-logo" className="text-slate-700 font-semibold text-xs">
                      URL логотипу
                    </Label>
                    <Input
                      id="team-logo"
                      value={teamForm.logo}
                      onChange={(e) => setTeamForm({ ...teamForm, logo: e.target.value })}
                      placeholder="https://example.com/logo.png"
                      className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Label htmlFor="team-roster" className="text-slate-700 font-semibold text-xs flex items-center justify-between">
                      <span>Склад команди</span>
                      <span className="text-[10px] text-slate-400 font-normal">Кожен гравець з нового рядка</span>
                    </Label>
                    <textarea
                      id="team-roster"
                      aria-describedby="team-roster-help"
                      rows={4}
                      value={teamForm.roster_text}
                      onChange={(e) => setTeamForm({ ...teamForm, roster_text: e.target.value })}
                      placeholder={`Андрій Шевченко\nАндрій Ярмоленко\nВіктор Циганков`}
                      className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg p-3 text-xs focus:ring-2 focus:ring-blue-500 font-mono mt-1"
                    />
                    <p id="team-roster-help" className="mt-2 text-xs leading-relaxed text-slate-500">
                      Після збереження кожен гравець автоматично з’явиться у «Статистиці гравців» і списку для голосування.
                      Повторні імена пропускаються, наявні голи та картки зберігаються. Видалення імені зі складу не видаляє історію гравця.
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-4">
                  <Button
                    type="submit"
                    disabled={loading}
                    className="bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-lg h-10 transition-colors px-6"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    {editingTeam ? "Оновити" : "Додати"} команду
                  </Button>
                  {editingTeam && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingTeam(null)
                        setTeamForm({ name: "", logo: "", city: "", roster_text: "" })
                      }}
                      className="bg-slate-100 border border-slate-200 text-slate-900 hover:bg-slate-200 rounded-lg h-10 px-4"
                    >
                      Скасувати
                    </Button>
                  )}
                </div>
              </form>

              <div className="space-y-3">
                {teams.length === 0 ? (
                  <div className="text-center py-12 text-slate-500 bg-white border border-slate-200 rounded-xl">
                    Немає команд. Додайте першу команду вище.
                  </div>
                ) : (
                  teams.map((team) => (
                    <div
                      key={team.id}
                      className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-xl shadow-sm hover:border-slate-300 transition-all"
                    >
                      <div className="flex items-center gap-4 flex-1">
                        <div className="w-10 h-10 rounded-md bg-white border border-slate-200 shadow-xs flex items-center justify-center p-1 shrink-0">
                          <SafeImage
                            loading="lazy"
                            src={team.logo || "/placeholder.svg?height=32&width=32"}
                            alt={team.name}
                            width={40}
                            height={40}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-900 text-base">{team.name}</span>
                          {team.city && (
                            <span className="text-xs font-medium text-slate-500">{team.city}</span>
                          )}
                          {team.roster && team.roster.length > 0 && (
                            <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full w-fit mt-1">
                              👥 {team.roster.length} {team.roster.length === 1 ? "гравець у заявці" : "гравців у заявці"}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2 w-full sm:w-auto">
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Редагувати команду ${team.name}`}
                          onClick={() => {
                            setEditingTeam(team)
                            setTeamForm({
                              name: team.name,
                              logo: team.logo || "",
                              city: team.city || "",
                              roster_text: team.roster ? team.roster.join("\n") : "",
                            })
                            revealEditForm(teamFormRef.current)
                          }}
                          className="border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg flex-1 sm:flex-none"
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleDeleteTeam(team.id)}
                          className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 rounded-lg flex-1 sm:flex-none"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="matches" className="space-y-4">
          {!currentChampionshipId || currentChampionshipId === 0 || championships.length === 0 ? (
            <div className="text-center py-12 text-slate-500 bg-white border border-slate-200 rounded-xl">
              Спочатку створіть чемпіонат
            </div>
          ) : teams.length < 2 ? (
            <div className="text-center py-12 text-slate-500 bg-white border border-slate-200 rounded-xl">
              Додайте принаймні 2 команди для створення матчів
            </div>
          ) : (
            <>
              <div className="bg-slate-100 p-4 rounded-xl mb-4 border border-slate-200 text-slate-900 text-xs sm:text-sm">
                <div>
                  <strong>Поточний чемпіонат:</strong> {championships.find((c) => c.id === currentChampionshipId)?.name}{" "}
                  ({championships.find((c) => c.id === currentChampionshipId)?.season})
                </div>
                <div className="text-slate-500 mt-1">Матчі будуть додані до цього чемпіонату</div>
              </div>
              <form
                ref={matchFormRef}
                onSubmit={handleMatchSubmit}
                className="scroll-mt-24 space-y-4 p-4 sm:scroll-mt-28 sm:p-6 bg-white border border-slate-200 rounded-xl shadow-sm"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="match-round" className="text-slate-700 font-semibold text-xs">
                      {currentChampionship?.tournament_type === "cup" ? "Стадія" : "Тур"}
                    </Label>
                    {currentChampionship?.tournament_type === "cup" ? (
                      <Select
                        value={matchForm.cup_stage}
                        onValueChange={(value) => setMatchForm({ ...matchForm, cup_stage: value })}
                      >
                        <SelectTrigger className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1">
                          <SelectValue placeholder="Оберіть стадію" />
                        </SelectTrigger>
                        <SelectContent className="bg-white border-slate-200">
                          {[...new Set([...CUP_STAGES, ...matches.map((match) => match.cup_stage).filter((stage): stage is string => Boolean(stage))])].map((stage) => (
                            <SelectItem key={stage} value={stage} className="text-slate-900 hover:bg-slate-50">
                              {stage}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        id="match-round"
                        type="number"
                        min="1"
                        value={matchForm.round || ""}
                        onChange={(e) => setMatchForm({ ...matchForm, round: Number(e.target.value) || 1 })}
                        className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                      />
                    )}
                  </div>
                  <div>
                    <Label htmlFor="match-date" className="text-slate-700 font-semibold text-xs">
                      Дата (за Києвом)
                    </Label>
                    <Input
                      id="match-date"
                      type="date"
                      value={matchForm.date}
                      onChange={(e) => setMatchForm({ ...matchForm, date: e.target.value })}
                      required
                      className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="match-time" className="text-slate-700 font-semibold text-xs">
                      Час матчу (за Києвом)
                    </Label>
                    <Input
                      id="match-time"
                      type="time"
                      step={60}
                      value={matchForm.match_time}
                      onChange={(e) => setMatchForm({ ...matchForm, match_time: e.target.value })}
                      className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-red-100 bg-red-50/60 p-3.5">
                  <Label htmlFor="match-youtube-url" className="flex items-center gap-2 text-slate-800 font-semibold text-xs">
                    <Tv className="h-4 w-4 text-red-600" />
                    YouTube-трансляція
                    <span className="font-medium text-slate-400">(необов’язково)</span>
                  </Label>
                  <Input
                    id="match-youtube-url"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    value={matchForm.youtube_url}
                    onChange={(e) => setMatchForm({ ...matchForm, youtube_url: e.target.value })}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="bg-white border-red-100 text-slate-900 rounded-lg h-10 mt-2"
                  />
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                    Підтримуються youtube.com, youtu.be, /live/ та /embed/. Посилання можна додати заздалегідь, а після завершення матчу воно автоматично показуватиметься як запис.
                  </p>
                  {canScheduleTelegram && matchForm.youtube_url.trim() && !matchForm.is_finished && !matchForm.is_technical_defeat && (
                    <div className="mt-3 space-y-2 border-t border-red-100 pt-3">
                      <Label htmlFor="match-telegram-lead" className="text-xs font-semibold text-slate-800">За скільки годин до матчу опублікувати анонс у Telegram</Label>
                      <Input id="match-telegram-lead" type="number" step="any" min="0.016" placeholder="Наприклад, 2 або 0,5"
                        value={matchForm.telegram_announce_hours}
                        onChange={(event) => setMatchForm({ ...matchForm, telegram_announce_hours: event.target.value })} />
                      <p className="text-xs text-slate-600">{telegramAnnouncementAt
                        ? `Час анонсу за Києвом: ${formatDateTimeForViewer(telegramAnnouncementAt, "uk-UA", TOURNAMENT_TIME_ZONE)}.`
                        : "Порожнє поле вимикає анонс для цього матчу."}</p>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="home-team" className="text-slate-700 font-semibold text-xs">
                      Господарі
                    </Label>
                    <Select
                      value={matchForm.home_team}
                      onValueChange={(value) => setMatchForm({ ...matchForm, home_team: value })}
                    >
                      <SelectTrigger className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1">
                        <SelectValue placeholder="Оберіть команду" />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-slate-200">
                        {teams.map((team) => (
                          <SelectItem key={team.id} value={team.name} className="text-slate-900 hover:bg-slate-50">
                            {team.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="away-team" className="text-slate-700 font-semibold text-xs">
                      Гості
                    </Label>
                    <Select
                      value={matchForm.away_team}
                      onValueChange={(value) => setMatchForm({ ...matchForm, away_team: value })}
                    >
                      <SelectTrigger className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1">
                        <SelectValue placeholder="Оберіть команду" />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-slate-200">
                        {teams
                          .filter((team) => team.name !== matchForm.home_team)
                          .map((team) => (
                            <SelectItem key={team.id} value={team.name} className="text-slate-900 hover:bg-slate-50">
                              {team.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Technical Defeat Section */}
                <div className="bg-red-50 p-4 rounded-xl border border-red-200 text-slate-900">
                  <div className="flex items-center space-x-2 mb-3">
                    <input
                      type="checkbox"
                      id="is-technical-defeat"
                      checked={matchForm.is_technical_defeat}
                      onChange={(e) => setMatchForm({ ...matchForm, is_technical_defeat: e.target.checked })}
                      className="w-4 h-4 text-red-600 bg-slate-50 border-red-300 rounded"
                    />
                    <Label
                      htmlFor="is-technical-defeat"
                      className="text-red-900 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="h-4 w-4 text-red-500" />
                      Технічна поразка
                    </Label>
                  </div>
                  {matchForm.is_technical_defeat && (
                    <div>
                      <Label htmlFor="technical-winner" className="text-red-950 font-semibold text-[11px]">
                        Переможець (технічна перемога)
                      </Label>
                      <Select
                        value={matchForm.technical_winner}
                        onValueChange={(value) => setMatchForm({ ...matchForm, technical_winner: value })}
                      >
                        <SelectTrigger className="bg-white border-red-200 text-slate-900 rounded-lg h-10 mt-1">
                          <SelectValue placeholder="Оберіть переможця" />
                        </SelectTrigger>
                        <SelectContent className="bg-white border-red-200">
                          {matchForm.home_team && (
                            <SelectItem value={matchForm.home_team} className="text-slate-900 hover:bg-red-50">
                              {matchForm.home_team}
                            </SelectItem>
                          )}
                          {matchForm.away_team && (
                            <SelectItem value={matchForm.away_team} className="text-slate-900 hover:bg-red-50">
                              {matchForm.away_team}
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {!matchForm.is_technical_defeat && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div>
                      <Label htmlFor="home-score" className="text-slate-700 font-semibold text-xs">
                        Голи господарів
                      </Label>
                      <Input
                        id="home-score"
                        type="number"
                        min="0"
                        value={matchForm.home_score}
                        onChange={(e) => setMatchForm({ ...matchForm, home_score: e.target.value })}
                        className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                      />
                    </div>
                    <div>
                      <Label htmlFor="away-score" className="text-slate-700 font-semibold text-xs">
                        Голи гостей
                      </Label>
                      <Input
                        id="away-score"
                        type="number"
                        min="0"
                        value={matchForm.away_score}
                        onChange={(e) => setMatchForm({ ...matchForm, away_score: e.target.value })}
                        className="bg-slate-50 border-slate-200 text-slate-900 rounded-lg h-10 mt-1"
                      />
                    </div>
                    <div className="flex items-center space-x-2 pt-6">
                      <input
                        type="checkbox"
                        id="is-finished"
                        checked={matchForm.is_finished}
                        onChange={(e) => setMatchForm({ ...matchForm, is_finished: e.target.checked })}
                        className="w-4 h-4 text-slate-900 bg-slate-50 border-slate-200 rounded"
                      />
                      <Label htmlFor="is-finished" className="text-slate-700 font-semibold text-xs cursor-pointer">
                        Завершено
                      </Label>
                    </div>
                  </div>
                )}

                {/* Penalty Shootout Section */}
                {currentChampionship?.tournament_type === "cup" &&
                  matchForm.is_finished &&
                  !matchForm.is_technical_defeat && (
                    <div className="bg-amber-50 p-4 rounded-xl border border-amber-200 text-slate-900">
                      <div className="flex items-center space-x-2 mb-3">
                        <input
                          type="checkbox"
                          id="finished-after-penalties"
                          checked={matchForm.finished_after_penalties}
                          onChange={(e) => setMatchForm({ ...matchForm, finished_after_penalties: e.target.checked })}
                          className="w-4 h-4 text-amber-700 bg-slate-50 border-amber-300 rounded"
                        />
                        <Label
                          htmlFor="finished-after-penalties"
                          className="text-amber-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <Crosshair className="h-4 w-4 text-amber-600" />
                          Матч закінчився після серії пенальті
                        </Label>
                      </div>

                      {matchForm.finished_after_penalties && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-3">
                          <div>
                            <Label htmlFor="penalty-home" className="text-amber-900 font-semibold text-xs">
                              Пенальті господарів
                            </Label>
                            <Input
                              id="penalty-home"
                              type="number"
                              min="0"
                              value={matchForm.penalty_home}
                              onChange={(e) => setMatchForm({ ...matchForm, penalty_home: e.target.value })}
                              className="bg-white border-amber-200 text-slate-900 rounded-lg h-10 mt-1"
                            />
                          </div>
                          <div>
                            <Label htmlFor="penalty-away" className="text-amber-900 font-semibold text-xs">
                              Пенальті гостей
                            </Label>
                            <Input
                              id="penalty-away"
                              type="number"
                              min="0"
                              value={matchForm.penalty_away}
                              onChange={(e) => setMatchForm({ ...matchForm, penalty_away: e.target.value })}
                              className="bg-white border-amber-200 text-slate-900 rounded-lg h-10 mt-1"
                            />
                          </div>
                          <div>
                            <Label htmlFor="penalty-winner" className="text-amber-900 font-semibold text-xs">
                              Переможець по пенальті
                            </Label>
                            <Select
                              value={matchForm.penalty_winner}
                              onValueChange={(value) => setMatchForm({ ...matchForm, penalty_winner: value })}
                            >
                              <SelectTrigger className="bg-white border-amber-200 text-slate-900 rounded-lg h-10 mt-1">
                                <SelectValue placeholder="Оберіть переможця" />
                              </SelectTrigger>
                              <SelectContent className="bg-white border-amber-200">
                                {matchForm.home_team && (
                                  <SelectItem value={matchForm.home_team} className="text-slate-900 hover:bg-amber-50">
                                    {matchForm.home_team}
                                  </SelectItem>
                                )}
                                {matchForm.away_team && (
                                  <SelectItem value={matchForm.away_team} className="text-slate-900 hover:bg-amber-50">
                                    {matchForm.away_team}
                                  </SelectItem>
                                )}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                <div className="flex flex-col sm:flex-row gap-4">
                  <Button
                    type="submit"
                    disabled={loading || !matchForm.home_team || !matchForm.away_team}
                    className="bg-slate-900 hover:bg-slate-800 text-white font-medium rounded-lg h-10 transition-colors px-6"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    {editingMatch ? "Оновити" : "Додати"} матч
                  </Button>
                  {editingMatch && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingMatch(null)
                        setMatchForm({
                          round: 1,
                          date: "",
                          home_team: "",
                          away_team: "",
                          home_score: "",
                          away_score: "",
                          is_finished: false,
                          match_time: "",
                          youtube_url: "",
                          telegram_announce_hours: "",
                          cup_stage: "",
                          is_technical_defeat: false,
                          technical_winner: "",
                          penalty_home: "",
                          penalty_away: "",
                          penalty_winner: "",
                          finished_after_penalties: false,
                        })
                      }}
                  className="bg-slate-100 border border-slate-200 text-slate-900 hover:bg-slate-200 rounded-lg h-10 px-4"
                    >
                      Скасувати
                    </Button>
                  )}
                </div>
              </form>

          <div className="space-y-3">
            {sortedMatches.length === 0 ? (
              <div className="text-center py-12 text-slate-500 bg-white border border-slate-200 rounded-xl">
                Немає матчів. Додайте перший матч вище.
              </div>
            ) : (
              adminMatchRounds.map((round) => {
                const roundStateKey = `${currentChampionshipId}:${round}`
                const isCollapsed = collapsedAdminRounds[roundStateKey] ?? true
                const roundMatches = sortedMatches.filter((m) => m.round === round)
                const roundTitle = currentChampionship?.tournament_type === "cup"
                  ? (new Set(roundMatches.map((match) => match.cup_stage).filter(Boolean)).size > 1 ? `Раунд ${round}` : roundMatches[0]?.cup_stage || `Раунд ${round}`)
                  : `Тур ${round}`

                return (
                  <div key={round} className="space-y-3">
                    {/* Round Spoiler Header */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      onClick={() => setCollapsedAdminRounds((prev) => ({
                        ...prev,
                        [roundStateKey]: !(prev[roundStateKey] ?? true),
                      }))}
                      className="min-w-0 flex-1 flex items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100/80 transition-all cursor-pointer select-none font-bold text-slate-800 text-xs sm:text-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0"></span>
                        <span>{roundTitle}</span>
                        <span className="text-[10px] font-bold text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200 shrink-0">
                          {roundMatches.length} {roundMatches.length === 1 ? "матч" : "матчі(в)"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 text-slate-500 text-xs font-semibold">
                        <span>{isCollapsed ? "Розгорнути" : "Згорнути"}</span>
                        {isCollapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                      </div>
                    </button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!currentChampionship || !roundMatches.some((match) => match.championship_id === currentChampionshipId)}
                      onClick={() => setPosterTarget({
                        mode: "round",
                        championshipId: currentChampionshipId,
                        matchIds: roundMatches.filter((match) => match.championship_id === currentChampionshipId).map((match) => match.id),
                      })}
                      className="shrink-0 border-blue-200 text-blue-700 hover:bg-blue-50"
                      aria-label={`Створити афішу: ${roundTitle}`}
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      Афіша {currentChampionship?.tournament_type === "cup" ? "етапу" : "туру"}
                    </Button>
                    </div>

                    {/* Matches List (when not collapsed) */}
                    {!isCollapsed && (
                      <div className="space-y-3">
                        {roundMatches.map((match) => (
                          <div
                            key={match.id}
                            className="p-4 bg-white border border-slate-200 rounded-xl shadow-sm hover:border-slate-300 transition-all"
                          >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
                    <div className="flex-1">
                      <div className="font-bold text-slate-900 text-base mb-1.5">
                        {currentChampionship?.tournament_type === "cup" && match.cup_stage
                          ? `${match.cup_stage}: ${match.home_team} - ${match.away_team}`
                          : `Тур ${match.round}: ${match.home_team} - ${match.away_team}`}
                      </div>
                      <div className="text-xs text-slate-500 font-medium flex flex-wrap items-center gap-4">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {match.date}
                        </span>
                        {match.match_time && (
                          <span className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {formatTime(match.match_time)}
                          </span>
                        )}
                        {(() => {
                          const statusInfo = getMatchStatusInfo(match)
                          return (
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${statusInfo.badgeClass}`}>
                              {statusInfo.status === "finished" ? statusInfo.scoreText : statusInfo.badgeText}
                            </span>
                          )
                        })()}
                        <YouTubeExternalLink
                          url={match.youtube_url}
                          label="YouTube"
                          ariaLabel={`Відкрити трансляцію матчу ${match.home_team} — ${match.away_team} на YouTube`}
                          className="flex items-center gap-1 text-red-600 hover:text-red-700 font-bold [&_svg]:h-3.5 [&_svg]:w-3.5"
                        />
                        {match.is_technical_defeat && (
                          <span className="flex items-center gap-1 text-red-700 font-medium">
                            <AlertTriangle className="h-3 w-3 text-red-500" />
                            Технічна поразка
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2 w-full sm:w-auto flex-wrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!currentChampionship || match.championship_id !== currentChampionshipId}
                        onClick={() => setPosterTarget({ mode: "match", championshipId: currentChampionshipId, matchIds: [match.id] })}
                        className="border-blue-200 text-blue-700 hover:bg-blue-50 rounded-lg flex-1 sm:flex-none"
                        aria-label={`Створити афішу матчу ${match.home_team} — ${match.away_team}`}
                      >
                        <ImagePlus className="h-4 w-4" aria-hidden="true" />
                        Афіша
                      </Button>
                      {telegramAccess?.canPublish && match.is_finished && !match.is_technical_defeat && match.home_score !== null && match.away_score !== null && (
                        <Button type="button" size="sm" variant="outline" onClick={() => setTelegramMatchId(match.id)}
                          className="border-sky-200 text-sky-800 hover:bg-sky-50 rounded-lg flex-1 sm:flex-none">
                          <Send className="h-4 w-4" aria-hidden="true" />
                          Поділитися в Telegram
                        </Button>
                      )}
                      {match.is_finished && !match.is_technical_defeat && (
                        <Button
                          type="button"
                          disabled={loading || matchEventsLoading}
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedMatchForGoals(match)
                            setSelectedMatchForVoting(null)
                            setGoalForm({
                              player_name: "",
                              team_name: match.home_team,
                              minute: "",
                              goal_type: "regular",
                            })
                            loadMatchEvents(match.id)
                            setMatchGoals([])
                            setMatchCards([])
                            setCardForm({ player_name: "", team_name: match.home_team, minute: "", card_type: "yellow" })
                          }}
                          className="border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg flex-1 sm:flex-none"
                        >
                          <Trophy className="h-4 w-4 mr-1.5 text-slate-400" />
                          Голи та картки зі складу
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedMatchForVoting(match)
                          setSelectedMatchForGoals(null)
                          setCandidateForm({
                            player_name: "",
                            team_name: match.home_team,
                          })
                          loadMatchVoting(match.id)
                        }}
                        className="border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg flex-1 sm:flex-none"
                      >
                        <Star className="h-4 w-4 mr-1.5 text-slate-400" />
                        Лев матчу
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Редагувати матч ${match.home_team} — ${match.away_team}`}
                        onClick={() => {
                          setEditingMatch(match)
                          setMatchForm({
                            round: match.round,
                            date: match.date,
                            home_team: match.home_team,
                            away_team: match.away_team,
                            home_score: match.home_score?.toString() || "",
                            away_score: match.away_score?.toString() || "",
                            is_finished: match.is_finished,
                            match_time: formatTime(match.match_time),
                            youtube_url: match.youtube_url || "",
                            telegram_announce_hours: match.telegram_announce_minutes ? String(match.telegram_announce_minutes / 60) : "",
                            cup_stage: match.cup_stage || "",
                            is_technical_defeat: match.is_technical_defeat || false,
                            technical_winner: match.technical_winner || "",
                            penalty_home: match.penalty_home?.toString() || "",
                            penalty_away: match.penalty_away?.toString() || "",
                            penalty_winner: match.penalty_winner || "",
                            finished_after_penalties: match.penalty_home !== null && match.penalty_away !== null,
                          })
                          revealEditForm(matchFormRef.current)
                        }}
                        className="border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg flex-1 sm:flex-none"
                      >
                        <Edit className="h-4 w-4 text-slate-400" />
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setMatchToDelete(match)}
                        aria-label={`Видалити матч: ${match.home_team} — ${match.away_team}`}
                        className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 rounded-lg flex-1 sm:flex-none"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Lion of the Match Voting Management */}
                  {selectedMatchForVoting?.id === match.id && (
                    <div className="mt-4 p-4 bg-slate-50 rounded-xl border border-slate-200 text-slate-900 space-y-6">
                      <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                        <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                        Голосування: Лев матчу · {match.home_team} vs {match.away_team}
                      </h4>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-4 border-b border-slate-200">
                        {/* Time Config */}
                        <form onSubmit={handleVotingTimeSubmit} className="space-y-3">
                          <h5 className="font-semibold text-xs text-slate-700">Час проведення (за Києвом)</h5>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label htmlFor="vote-start-time" className="text-slate-600 text-xs">Початок</Label>
                              <Input
                                id="vote-start-time"
                                type="datetime-local"
                                step={60}
                                value={votingTimeForm.start_time}
                                onChange={(e) => setVotingTimeForm({ ...votingTimeForm, start_time: e.target.value })}
                                className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs mt-1"
                              />
                            </div>
                            <div>
                              <Label htmlFor="vote-end-time" className="text-slate-600 text-xs">Завершення</Label>
                              <Input
                                id="vote-end-time"
                                type="datetime-local"
                                step={60}
                                value={votingTimeForm.end_time}
                                onChange={(e) => setVotingTimeForm({ ...votingTimeForm, end_time: e.target.value })}
                                className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs mt-1"
                              />
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-500" title={TOURNAMENT_TIME_ZONE}>
                            Вкажіть час за Києвом; глядачі бачитимуть його у своєму часовому поясі.
                          </p>
                          <div className="flex flex-wrap gap-1 bg-slate-100 p-1.5 rounded-lg">
                            <button
                              type="button"
                              onClick={() => applyPreset("match24", match)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Матч +24г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("match48", match)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Матч +48г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("now24", match)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Зараз +24г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("now48", match)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Зараз +48г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("clear", match)}
                              className="text-[10px] font-medium text-red-650 hover:bg-red-50 px-2 py-1 rounded transition-all bg-transparent ml-auto"
                            >
                              Очистити
                            </button>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              type="submit"
                              disabled={loading}
                              size="sm"
                              className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-8 px-3 rounded-lg"
                            >
                              Зберегти час
                            </Button>
                          </div>
                        </form>

                        {/* Status Toggle */}
                        <div className="flex flex-col justify-between space-y-3">
                          <div>
                            <h5 className="font-semibold text-xs text-slate-700">Статус голосування</h5>
                            <p className="text-xs text-slate-500 mt-1">
                              Голосування наразі:{" "}
                              <span className={`font-bold ${matchVoting?.is_active ? "text-emerald-600" : "text-red-500"}`}>
                                {matchVoting?.is_active ? "УВІМКНЕНО" : "ВИМКНЕНО"}
                              </span>
                            </p>
                          </div>
                          <div>
                            <Button
                              type="button"
                              onClick={handleToggleVotingActiveState}
                              disabled={loading}
                              size="sm"
                              className={`text-white text-xs h-8 px-4 rounded-lg font-medium ${
                                matchVoting?.is_active
                                  ? "bg-red-600 hover:bg-red-700"
                                  : "bg-emerald-600 hover:bg-emerald-700"
                              }`}
                            >
                              {matchVoting?.is_active ? "Вимкнути голосування" : "Увімкнути голосування"}
                            </Button>
                          </div>
                        </div>
                      </div>

                      {/* Add Candidate Form */}
                      <form onSubmit={handleAddCandidateSubmit} className="space-y-3 pb-4 border-b border-slate-200">
                        <h5 className="font-semibold text-xs text-slate-700">Додати кандидата</h5>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <Label htmlFor="candidate-player-name" className="text-slate-600 text-xs">Ім'я гравця</Label>
                            <Input
                              id="candidate-player-name"
                              value={candidateForm.player_name}
                              onChange={(e) => setCandidateForm({ ...candidateForm, player_name: e.target.value })}
                              required
                              placeholder="Введіть ім'я гравця"
                              className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs"
                            />
                          </div>
                          <div>
                            <Label htmlFor="candidate-team-name" className="text-slate-600 text-xs">Команда</Label>
                            <Select
                              value={candidateForm.team_name}
                              onValueChange={(value) => setCandidateForm({ ...candidateForm, team_name: value })}
                            >
                              <SelectTrigger className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-white border-slate-200">
                                <SelectItem value={match.home_team} className="text-slate-900">
                                  {match.home_team} (Господарі)
                                </SelectItem>
                                <SelectItem value={match.away_team} className="text-slate-900">
                                  {match.away_team} (Гості)
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <Button
                          type="submit"
                          disabled={loading}
                          size="sm"
                          className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-8 px-3 rounded-lg"
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" />
                          Додати гравця
                        </Button>
                      </form>

                      {/* Candidates Lists */}
                      <div className="space-y-4">
                        <h5 className="font-semibold text-xs text-slate-700">Список кандидатів</h5>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Home Candidates */}
                          <div className="space-y-2 border border-slate-200 p-3 rounded-lg bg-white">
                            <h6 className="font-bold text-xs text-slate-800 pb-1 border-b border-slate-100">
                              {match.home_team}
                            </h6>
                            {votingCandidates.filter(c => c.team_name === match.home_team).length === 0 ? (
                              <div className="text-xs text-slate-400 py-2">Гравців не додано</div>
                            ) : (
                              <div className="space-y-1.5">
                                {votingCandidates.filter(c => c.team_name === match.home_team).map((candidate) => (
                                  <div key={candidate.id} className="flex items-center justify-between gap-2 p-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
                                    {editingCandidateId === candidate.id ? (
                                      <div className="flex items-center gap-1.5 w-full">
                                        <Input
                                          value={editingCandidateName}
                                          onChange={(e) => setEditingCandidateName(e.target.value)}
                                          className="border-slate-300 text-slate-900 rounded h-7 text-xs px-2 py-0.5 flex-1"
                                        />
                                        <Button size="sm" onClick={handleSaveEditCandidate} className="bg-slate-900 text-white text-[10px] h-7 px-2">Зберегти</Button>
                                        <Button size="sm" variant="outline" onClick={() => setEditingCandidateId(null)} className="h-7 px-2 text-[10px]">Скасувати</Button>
                                      </div>
                                    ) : (
                                      <>
                                        <span className="font-medium text-slate-900">{candidate.player_name}</span>
                                        <div className="flex items-center gap-1">
                                          <span className="text-[10px] text-slate-500 font-semibold mr-1">{candidate.votes || 0} гол.</span>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleStartEditCandidate(candidate)}
                                            className="h-6 w-6 p-0 border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                            type="button"
                                          >
                                            <Edit className="h-3 w-3" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            onClick={() => handleDeleteCandidate(candidate.id)}
                                            className="h-6 w-6 p-0 bg-red-50 border border-red-200 text-red-600 hover:bg-red-100"
                                            type="button"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </Button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Away Candidates */}
                          <div className="space-y-2 border border-slate-200 p-3 rounded-lg bg-white">
                            <h6 className="font-bold text-xs text-slate-800 pb-1 border-b border-slate-100">
                              {match.away_team}
                            </h6>
                            {votingCandidates.filter(c => c.team_name === match.away_team).length === 0 ? (
                              <div className="text-xs text-slate-400 py-2">Гравців не додано</div>
                            ) : (
                              <div className="space-y-1.5">
                                {votingCandidates.filter(c => c.team_name === match.away_team).map((candidate) => (
                                  <div key={candidate.id} className="flex items-center justify-between gap-2 p-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
                                    {editingCandidateId === candidate.id ? (
                                      <div className="flex items-center gap-1.5 w-full">
                                        <Input
                                          value={editingCandidateName}
                                          onChange={(e) => setEditingCandidateName(e.target.value)}
                                          className="border-slate-300 text-slate-900 rounded h-7 text-xs px-2 py-0.5 flex-1"
                                        />
                                        <Button size="sm" onClick={handleSaveEditCandidate} className="bg-slate-900 text-white text-[10px] h-7 px-2">Зберегти</Button>
                                        <Button size="sm" variant="outline" onClick={() => setEditingCandidateId(null)} className="h-7 px-2 text-[10px]">Скасувати</Button>
                                      </div>
                                    ) : (
                                      <>
                                        <span className="font-medium text-slate-900">{candidate.player_name}</span>
                                        <div className="flex items-center gap-1">
                                          <span className="text-[10px] text-slate-500 font-semibold mr-1">{candidate.votes || 0} гол.</span>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleStartEditCandidate(candidate)}
                                            className="h-6 w-6 p-0 border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                            type="button"
                                          >
                                            <Edit className="h-3 w-3" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            onClick={() => handleDeleteCandidate(candidate.id)}
                                            className="h-6 w-6 p-0 bg-red-50 border border-red-200 text-red-600 hover:bg-red-100"
                                            type="button"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </Button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setSelectedMatchForVoting(null)}
                          className="border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg h-9 text-xs"
                        >
                          Закрити панель голосування
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Match Events (Goals & Cards) Management */}
                  {selectedMatchForGoals?.id === match.id && (
                    <div id={`match-events-${match.id}`} className="scroll-mt-24 mt-4 p-4 sm:p-5 bg-white rounded-xl border border-slate-200 text-slate-900 shadow-sm space-y-6">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
                          <Trophy className="h-4 w-4 text-[var(--lg-blue)]" />
                          Події матчу: {match.home_team} {match.home_score !== null ? match.home_score : ""} - {match.away_score !== null ? match.away_score : ""} {match.away_team}
                        </h4>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedMatchForGoals(null)}
                          className="text-xs text-slate-500 hover:text-slate-900"
                        >
                          Закрити
                        </Button>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-500">
                        Додавання та видалення подій автоматично оновлює статистику гравців. Обирайте імена зі складу команди, щоб зберегти єдину історію гравця.
                      </p>
                      {/* --- SECTION 1: GOALS --- */}
                      <MatchPlayerEvents
                        key={match.id}
                        match={match}
                        squads={[match.home_team, match.away_team].map(team => ({ team, names: getEventPlayerNames(team) }))}
                        goals={matchGoals}
                        cards={matchCards}
                        disabled={loading || matchEventsLoading || matchEventsError}
                        onAdd={(team, name, type) => handleQuickMatchEvent(match, team, name, type)}
                      />
                      {matchEventsError && <div role="alert" className="space-y-2 text-sm text-red-700">
                        <p>Не вдалося оновити список подій. Завантажте його перед наступним внесенням, щоб уникнути повторів.</p>
                        <Button type="button" variant="outline" disabled={loading || matchEventsLoading} onClick={() => void loadMatchEvents(match.id)}>Повторити завантаження подій</Button>
                      </div>}
                      <p className="text-xs font-semibold text-slate-600">Детальні події з хвилиною, пенальті та автоголами</p>
                      <div className="space-y-4">
                        <h5 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                          <Target className="h-4 w-4 text-emerald-600" />
                          1. Забиті голи
                        </h5>

                        {/* Add Goal Form */}
                        <form onSubmit={handleAddMatchGoal} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label htmlFor="goal-player-name" className="text-slate-700 font-medium text-xs">
                                Ім'я гравця (автор голу)
                              </Label>
                              <select
                                id="goal-player-name"
                                value={goalForm.player_name}
                                onChange={(e) => setGoalForm({ ...goalForm, player_name: e.target.value })}
                                required
                                className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg h-10 px-2 text-xs"
                              >
                                <option value="">Оберіть автора голу</option>
                                {getEventPlayerNames(goalForm.team_name).map((name) => <option key={name} value={name}>{name}</option>)}
                              </select>
                              <p className="mt-1 text-[11px] text-slate-500">Якщо гравця немає, додайте його в «Команди → Склад команди».</p>
                            </div>
                            <div>
                              <Label htmlFor="goal-team-name" className="text-slate-700 font-medium text-xs">
                                Команда
                              </Label>
                              <Select
                                value={goalForm.team_name}
                                onValueChange={(value) => setGoalForm({ ...goalForm, team_name: value, player_name: "" })}
                              >
                                <SelectTrigger className="bg-white border-slate-200 text-slate-900 rounded-lg h-9 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white border-slate-200">
                                  <SelectItem value={match.home_team} className="text-slate-900 text-xs">
                                    {match.home_team}
                                  </SelectItem>
                                  <SelectItem value={match.away_team} className="text-slate-900 text-xs">
                                    {match.away_team}
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label htmlFor="goal-minute" className="text-slate-700 font-medium text-xs">
                                Хвилина (1-120)
                              </Label>
                              <Input
                                id="goal-minute"
                                type="number"
                                min="1"
                                max="120"
                                placeholder="45"
                                value={goalForm.minute}
                                onChange={(e) => setGoalForm({ ...goalForm, minute: e.target.value })}
                                className="bg-white border-slate-200 text-slate-900 rounded-lg h-9 text-xs"
                              />
                            </div>
                            <div>
                              <Label htmlFor="goal-type" className="text-slate-700 font-medium text-xs">
                                Тип голу
                              </Label>
                              <Select
                                value={goalForm.goal_type}
                                onValueChange={(value) =>
                                  setGoalForm({ ...goalForm, goal_type: value as "regular" | "penalty" | "own_goal" })
                                }
                              >
                                <SelectTrigger className="bg-white border-slate-200 text-slate-900 rounded-lg h-9 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white border-slate-200">
                                  <SelectItem value="regular" className="text-slate-900 text-xs">
                                    Звичайний
                                  </SelectItem>
                                  <SelectItem value="penalty" className="text-slate-900 text-xs">
                                    Пенальті (пен.)
                                  </SelectItem>
                                  <SelectItem value="own_goal" className="text-slate-900 text-xs">
                                    Автогол (авт.)
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <Button
                            type="submit"
                            disabled={loading}
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-xs h-9"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            Додати гол
                          </Button>
                        </form>

                        {/* Goals List */}
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-slate-600">Список доданих голів ({matchGoals.length}):</div>
                          {matchGoals.length === 0 ? (
                            <div className="text-xs text-slate-400 italic py-2">Голів ще не додано</div>
                          ) : (
                            <div className="space-y-1.5">
                              {matchGoals.map((goal) => (
                                <div
                                  key={goal.id}
                                  className="flex flex-wrap gap-2 items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 text-xs"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-slate-900">{goal.player_name}</span>
                                    <span className="text-slate-500">({goal.team_name})</span>
                                    {goal.minute && <span className="font-bold text-slate-700">{goal.minute}'</span>}
                                    {goal.goal_type === "penalty" && (
                                      <span className="text-amber-600 font-semibold">(пен.)</span>
                                    )}
                                    {goal.goal_type === "own_goal" && (
                                      <span className="text-red-500 font-semibold">(автогол)</span>
                                    )}
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setEditingEvent({ kind: "goal", event: goal })}
                                    disabled={loading || matchEventsLoading || matchEventsError}
                                    aria-label={`Редагувати гол: ${goal.player_name}`}
                                    className="h-7 px-2 text-blue-700 hover:bg-blue-50 rounded-md"
                                  >
                                    Редагувати
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={loading || matchEventsLoading}
                                    onClick={() => handleDeleteMatchGoal(goal.id)}
                                    className="h-7 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-md"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                                    Видалити
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* --- SECTION 2: CARDS --- */}
                      <div className="space-y-4 pt-4 border-t border-slate-100">
                        <h5 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 text-amber-500" />
                          2. Картки (Жовті / Червоні)
                        </h5>

                        {/* Add Card Form */}
                        <form onSubmit={handleAddMatchCard} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label htmlFor="card-player-name" className="text-slate-700 font-medium text-xs">
                                Ім'я гравця
                              </Label>
                              <select
                                id="card-player-name"
                                value={cardForm.player_name}
                                onChange={(e) => setCardForm({ ...cardForm, player_name: e.target.value })}
                                required
                                className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg h-10 px-2 text-xs"
                              >
                                <option value="">Оберіть гравця</option>
                                {getEventPlayerNames(cardForm.team_name).map((name) => <option key={name} value={name}>{name}</option>)}
                              </select>
                              <p className="mt-1 text-[11px] text-slate-500">Вибирайте гравця зі складу обраної команди.</p>
                            </div>
                            <div>
                              <Label htmlFor="card-team-name" className="text-slate-700 font-medium text-xs">
                                Команда
                              </Label>
                              <Select
                                value={cardForm.team_name}
                                onValueChange={(value) => setCardForm({ ...cardForm, team_name: value, player_name: "" })}
                              >
                                <SelectTrigger className="bg-white border-slate-200 text-slate-900 rounded-lg h-9 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white border-slate-200">
                                  <SelectItem value={match.home_team} className="text-slate-900 text-xs">
                                    {match.home_team}
                                  </SelectItem>
                                  <SelectItem value={match.away_team} className="text-slate-900 text-xs">
                                    {match.away_team}
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label htmlFor="card-minute" className="text-slate-700 font-medium text-xs">
                                Хвилина (1-120)
                              </Label>
                              <Input
                                id="card-minute"
                                type="number"
                                min="1"
                                max="120"
                                placeholder="60"
                                value={cardForm.minute}
                                onChange={(e) => setCardForm({ ...cardForm, minute: e.target.value })}
                                className="bg-white border-slate-200 text-slate-900 rounded-lg h-9 text-xs"
                              />
                            </div>
                            <div>
                              <Label htmlFor="card-type" className="text-slate-700 font-medium text-xs">
                                Тип картки
                              </Label>
                              <Select
                                value={cardForm.card_type}
                                onValueChange={(value) =>
                                  setCardForm({ ...cardForm, card_type: value as "yellow" | "red" | "yellow_red" })
                                }
                              >
                                <SelectTrigger className="bg-white border-slate-200 text-slate-900 rounded-lg h-9 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-white border-slate-200">
                                  <SelectItem value="yellow" className="text-slate-900 text-xs">
                                    🟨 Жовта картка
                                  </SelectItem>
                                  <SelectItem value="red" className="text-slate-900 text-xs">
                                    🟥 Червона картка
                                  </SelectItem>
                                  <SelectItem value="yellow_red" className="text-slate-900 text-xs">
                                    🟨🟥 Друга жовта (червона)
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                              <p className="mt-1 text-[11px] text-slate-500">Друга жовта додає одну жовту та одну червону. Першу жовту внесіть окремою подією.</p>
                            </div>
                          </div>
                          <Button
                            type="submit"
                            disabled={loading}
                            size="sm"
                            className="bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg text-xs h-9"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            Додати картку
                          </Button>
                        </form>

                        {/* Cards List */}
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-slate-600">Список доданих карток ({matchCards.length}):</div>
                          {matchCards.length === 0 ? (
                            <div className="text-xs text-slate-400 italic py-2">Карток ще не додано</div>
                          ) : (
                            <div className="space-y-1.5">
                              {matchCards.map((card) => (
                                <div
                                  key={card.id}
                                  className="flex flex-wrap gap-2 items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 text-xs"
                                >
                                  <div className="flex items-center gap-2">
                                    {card.card_type === "yellow" && (
                                      <span className="w-2.5 h-3.5 bg-amber-400 rounded-sm inline-block shadow-sm"></span>
                                    )}
                                    {card.card_type === "red" && (
                                      <span className="w-2.5 h-3.5 bg-red-500 rounded-sm inline-block shadow-sm"></span>
                                    )}
                                    {card.card_type === "yellow_red" && (
                                      <span className="flex gap-0.5">
                                        <span className="w-2 h-3.5 bg-amber-400 rounded-sm inline-block"></span>
                                        <span className="w-2 h-3.5 bg-red-500 rounded-sm inline-block"></span>
                                      </span>
                                    )}
                                    <span className="font-bold text-slate-900">{card.player_name}</span>
                                    <span className="text-slate-500">({card.team_name})</span>
                                    {card.minute && <span className="font-bold text-slate-700">{card.minute}'</span>}
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setEditingEvent({ kind: "card", event: card })}
                                    disabled={loading || matchEventsLoading || matchEventsError}
                                    aria-label={`Редагувати картку: ${card.player_name}`}
                                    className="h-7 px-2 text-blue-700 hover:bg-blue-50 rounded-md"
                                  >
                                    Редагувати
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={loading || matchEventsLoading}
                                    onClick={() => handleDeleteMatchCard(card.id)}
                                    className="h-7 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-md"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                                    Видалити
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )
    })
  )}
  </div>
</>
          )}
        </TabsContent>

        {/* Player statistics */}
        <TabsContent value="players" className="space-y-4">
          {!currentChampionshipId || championships.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white py-8 text-center text-slate-500">Спочатку створіть чемпіонат</div>
          ) : playerStatsLoadFailed ? (
            <div role="alert" className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p>Не вдалося завантажити статистику гравців. Спробуйте ще раз.</p>
              <Button type="button" variant="outline" onClick={() => void loadData()}>Спробувати ще раз</Button>
            </div>
          ) : teams.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white py-8 text-center text-slate-500">Додайте команди для створення гравців</div>
          ) : (
            <PlayerStatisticsModule
              key={currentChampionshipId}
              championshipId={currentChampionshipId}
              players={players}
              teams={teams}
              organizerName={organizerName}
              onChange={async () => { await loadData(); onDataChange?.() }}
            />
          )}
        </TabsContent>

        {/* Lion of the Match Voting Tab */}
        <TabsContent value="votings" className="space-y-4">
          {!currentChampionshipId || currentChampionshipId === 0 || championships.length === 0 ? (
            <div className="text-center py-8 sm:py-12 text-slate-400 bg-white border border-slate-200 rounded-lg">
              Спочатку створіть чемпіонат
            </div>
          ) : matches.length === 0 ? (
            <div className="text-center py-8 sm:py-12 text-slate-400 bg-white border border-slate-200 rounded-lg">
              Додайте матчі для керування голосуваннями
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                <div className="text-sm text-slate-900 font-semibold">
                  <strong>Керування голосуванням «Лев матчу»</strong>
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Оберіть матч нижче, щоб додати кандидатів та відкрити/закрити голосування.
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Matches List */}
                <div className="lg:col-span-1 border border-slate-200 rounded-xl bg-white overflow-hidden shadow-sm h-[500px] flex flex-col">
                  <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Матчі чемпіонату</span>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none text-[10px] font-semibold text-slate-600">
                        <input
                          type="checkbox"
                          checked={hideCompletedVotings}
                          onChange={(e) => setHideCompletedVotings(e.target.checked)}
                          className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 h-3.5 w-3.5"
                        />
                        <span>Приховати завершені</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none text-[10px] font-semibold text-slate-600">
                        <input
                          type="checkbox"
                          checked={showOnlyVotingsWithBroadcast}
                          onChange={(e) => setShowOnlyVotingsWithBroadcast(e.target.checked)}
                          className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 h-3.5 w-3.5"
                        />
                        <span>Тільки з трансляцією</span>
                      </label>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
                    {filteredVotingMatches.map((match) => (
                        <button
                          key={match.id}
                          type="button"
                          onClick={() => {
                            setSelectedMatchForVoting(match)
                            setCandidateForm({
                              player_name: "",
                              team_name: match.home_team,
                            })
                            loadMatchVoting(match.id)
                          }}
                          className={`w-full text-left p-3 hover:bg-slate-50 transition-colors text-xs space-y-1.5 ${
                            selectedMatchForVoting?.id === match.id ? "bg-slate-100/80 font-medium" : ""
                          }`}
                        >
                          <div className="font-bold text-slate-900 flex justify-between items-center">
                            <span>{match.home_team} — {match.away_team}</span>
                            <span className="text-[10px] text-slate-400">
                              {currentChampionship?.tournament_type === "cup" && match.cup_stage
                                ? match.cup_stage
                                : `Тур ${match.round}`}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center justify-between">
                            <span>{match.date} {formatTime(match.match_time)}</span>
                            <span className="font-semibold text-slate-600">
                              {match.is_finished ? `${match.home_score}:${match.away_score}` : "Не зіграно"}
                            </span>
                          </div>
                        </button>
                      ))}
                  </div>
                </div>

                {/* Voting Settings / Candidates Manager */}
                <div className="lg:col-span-2">
                  {selectedMatchForVoting ? (
                    <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 sm:p-6 space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                        <div>
                          <h4 className="font-bold text-slate-950 text-base">
                            {selectedMatchForVoting.home_team} vs {selectedMatchForVoting.away_team}
                          </h4>
                          <p className="text-xs text-slate-500 mt-1">
                            {selectedMatchForVoting.date} {selectedMatchForVoting.match_time && `· ${formatTime(selectedMatchForVoting.match_time)}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap justify-end">
                          <span className="text-xs font-medium text-slate-500">Статус:</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            matchVoting?.is_active ? "bg-emerald-100 text-emerald-800 border-emerald-200" : "bg-red-100 text-red-800 border-red-200"
                          }`}>
                            {matchVoting?.is_active ? "УВІМКНЕНО" : "ВИМКНЕНО"}
                          </span>

                          {/* OBS / vMix Copy Link Button */}
                          <Button
                            size="sm"
                            type="button"
                            onClick={() => {
                              const url = `${window.location.origin}/obs/lion-voting?matchId=${selectedMatchForVoting.id}`
                              navigator.clipboard.writeText(url)
                              alert(`✅ Посилання для OBS Studio / vMix успішно скопійовано!\n\n${url}\n\nІнструкція:\n1. В OBS/vMix додайте джерело "Браузер" (Web Browser).\n2. Вставте посилання у поле URL.\n3. Встановіть розмір 450×360, а позицію змініть у vMix.\n4. Результати оновлюються кожні 5 секунд. Для інтервалу 10 секунд додайте &refresh=10.\n5. Фон прозорий, а картка статична — без анімацій.`)
                            }}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs h-8 px-3 rounded-lg shadow-xs flex items-center gap-1.5 cursor-pointer border border-amber-400"
                            title="Скопіювати посилання для OBS Studio та vMix"
                          >
                            <Tv className="w-3.5 h-3.5" />
                            <span>OBS / vMix Посилання</span>
                          </Button>

                          <a
                            href={`/obs/lion-voting?matchId=${selectedMatchForVoting.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-semibold px-2 py-1 bg-blue-50 border border-blue-200 rounded-lg transition-colors"
                            title="Відкрити попередній перегляд віджета"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Тест</span>
                          </a>
                        </div>
                      </div>

                      {/* Config & Toggle */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-slate-200">
                        {/* Time Settings */}
                        <form onSubmit={handleVotingTimeSubmit} className="space-y-3">
                          <h5 className="font-bold text-xs text-slate-800">Час проведення (за Києвом)</h5>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label htmlFor="voting-tab-start-time" className="text-slate-600 text-[11px] font-semibold">Початок</Label>
                              <Input
                                id="voting-tab-start-time"
                                type="datetime-local"
                                step={60}
                                value={votingTimeForm.start_time}
                                onChange={(e) => setVotingTimeForm({ ...votingTimeForm, start_time: e.target.value })}
                                className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs mt-1"
                              />
                            </div>
                            <div>
                              <Label htmlFor="voting-tab-end-time" className="text-slate-600 text-[11px] font-semibold">Кінець</Label>
                              <Input
                                id="voting-tab-end-time"
                                type="datetime-local"
                                step={60}
                                value={votingTimeForm.end_time}
                                onChange={(e) => setVotingTimeForm({ ...votingTimeForm, end_time: e.target.value })}
                                className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs mt-1"
                              />
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-500" title={TOURNAMENT_TIME_ZONE}>
                            Вкажіть час за Києвом; глядачі бачитимуть його у своєму часовому поясі.
                          </p>
                          <div className="flex flex-wrap gap-1 bg-slate-100 p-1.5 rounded-lg">
                            <button
                              type="button"
                              onClick={() => applyPreset("match24", selectedMatchForVoting)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Матч +24г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("match48", selectedMatchForVoting)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Матч +48г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("now24", selectedMatchForVoting)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Зараз +24г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("now48", selectedMatchForVoting)}
                              className="text-[10px] font-medium text-slate-700 hover:bg-white hover:shadow-xs px-2 py-1 rounded transition-all bg-transparent"
                            >
                              Зараз +48г
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPreset("clear", selectedMatchForVoting)}
                              className="text-[10px] font-medium text-red-650 hover:bg-red-50 px-2 py-1 rounded transition-all bg-transparent ml-auto"
                            >
                              Очистити
                            </button>
                          </div>
                          <Button
                            type="submit"
                            disabled={loading}
                            size="sm"
                            className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-8 px-3 rounded-lg"
                          >
                            Зберегти час
                          </Button>
                        </form>

                        {/* Status controls */}
                        <div className="flex flex-col justify-between space-y-3">
                          <div>
                            <h5 className="font-bold text-xs text-slate-800">Керування станом</h5>
                            <p className="text-xs text-slate-500 mt-1">
                              Ви можете активувати або деактивувати голосування вручну в будь-який момент.
                            </p>
                          </div>
                          <Button
                            type="button"
                            onClick={handleToggleVotingActiveState}
                            disabled={loading}
                            className={`w-full text-white text-xs h-9 rounded-lg font-semibold ${
                              matchVoting?.is_active ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"
                            }`}
                          >
                            {matchVoting?.is_active ? "Вимкнути голосування" : "Увімкнути голосування"}
                          </Button>
                        </div>
                      </div>

                      {/* Add Candidates form */}
                      <form onSubmit={handleAddCandidateSubmit} className="space-y-3 pb-6 border-b border-slate-200">
                        <h5 className="font-bold text-xs text-slate-800">Додати кандидата</h5>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <Label htmlFor="voting-tab-player-name" className="text-slate-600 text-[11px] font-semibold">Ім'я гравця</Label>
                            <Input
                              id="voting-tab-player-name"
                              value={candidateForm.player_name}
                              onChange={(e) => setCandidateForm({ ...candidateForm, player_name: e.target.value })}
                              required
                              placeholder="Введіть ім'я гравця"
                              className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs mt-1"
                            />
                          </div>
                          <div>
                            <Label htmlFor="voting-tab-team-name" className="text-slate-600 text-[11px] font-semibold">Команда</Label>
                            <Select
                              value={candidateForm.team_name}
                              onValueChange={(value) => setCandidateForm({ ...candidateForm, team_name: value })}
                            >
                              <SelectTrigger className="border-slate-200 text-slate-900 rounded-lg h-9 text-xs mt-1">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-white border-slate-200">
                                <SelectItem value={selectedMatchForVoting.home_team} className="text-slate-900">
                                  {selectedMatchForVoting.home_team} (Господарі)
                                </SelectItem>
                                <SelectItem value={selectedMatchForVoting.away_team} className="text-slate-900">
                                  {selectedMatchForVoting.away_team} (Гості)
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="submit"
                            disabled={loading}
                            size="sm"
                            className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-8 px-3 rounded-lg"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            Додати гравця
                          </Button>
                          <Button
                            type="button"
                            onClick={handleImportRosterCandidates}
                            disabled={loading}
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-8 px-3 rounded-lg flex items-center gap-1.5 shadow-xs"
                            title="Автоматично імпортувати гравців зі збережених складів команд для цього матчу"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>⚡ Додати всіх із заявки (складу)</span>
                          </Button>
                        </div>
                      </form>

                      {/* Candidates Lists */}
                      <div className="space-y-4">
                        <h5 className="font-bold text-xs text-slate-800">Список кандидатів</h5>
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Home Candidates */}
                          <div className="space-y-2 border border-slate-200 p-3 rounded-lg bg-white">
                            <h6 className="font-bold text-xs text-slate-800 pb-1 border-b border-slate-100 flex items-center justify-between">
                              <span>{selectedMatchForVoting.home_team}</span>
                              <span className="text-[10px] text-slate-400 font-normal">
                                {votingCandidates.filter(c => c.team_name === selectedMatchForVoting.home_team).length} у списку
                              </span>
                            </h6>
                            {votingCandidates.filter(c => c.team_name === selectedMatchForVoting.home_team).length === 0 ? (
                              <div className="text-xs text-slate-400 py-2">Гравців не додано</div>
                            ) : (
                              <div className="space-y-1.5">
                                {votingCandidates.filter(c => c.team_name === selectedMatchForVoting.home_team).map((candidate) => (
                                  <div key={candidate.id} className={`flex items-center justify-between gap-2 p-1.5 border rounded-md text-xs transition-all ${
                                    candidate.is_hidden ? "bg-amber-50/70 border-amber-200 text-slate-400" : "bg-slate-50 border-slate-200"
                                  }`}>
                                    {editingCandidateId === candidate.id ? (
                                      <div className="flex items-center gap-1.5 w-full">
                                        <Input
                                          value={editingCandidateName}
                                          onChange={(e) => setEditingCandidateName(e.target.value)}
                                          className="border-slate-300 text-slate-900 rounded h-7 text-xs px-2 py-0.5 flex-1"
                                        />
                                        <Button size="sm" onClick={handleSaveEditCandidate} className="bg-slate-900 text-white text-[10px] h-7 px-2">Зберегти</Button>
                                        <Button size="sm" variant="outline" onClick={() => setEditingCandidateId(null)} className="h-7 px-2 text-[10px]">Скасувати</Button>
                                      </div>
                                    ) : (
                                      <>
                                        <span className={`font-medium ${candidate.is_hidden ? "line-through text-slate-400" : "text-slate-900"}`}>
                                          {candidate.player_name}
                                          {candidate.is_hidden && <span className="no-underline text-[9px] font-bold text-amber-700 ml-1.5">(Прихований)</span>}
                                        </span>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <span className="text-[10px] text-slate-500 font-semibold mr-0.5">{candidate.votes || 0} гол.</span>
                                          
                                          {/* Toggle Visibility Button */}
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleToggleCandidateVisibility(candidate.id, !!candidate.is_hidden)}
                                            className={`h-6 w-6 p-0 border ${
                                              candidate.is_hidden
                                                ? "bg-amber-100 border-amber-300 text-amber-800 hover:bg-amber-200"
                                                : "border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                            }`}
                                            type="button"
                                            title={candidate.is_hidden ? "Показати у голосуванні" : "Приховати з голосування"}
                                          >
                                            {candidate.is_hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                          </Button>

                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleStartEditCandidate(candidate)}
                                            className="h-6 w-6 p-0 border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                            type="button"
                                          >
                                            <Edit className="h-3 w-3" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            onClick={() => handleDeleteCandidate(candidate.id)}
                                            className="h-6 w-6 p-0 bg-red-50 border border-red-200 text-red-600 hover:bg-red-100"
                                            type="button"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </Button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Away Candidates */}
                          <div className="space-y-2 border border-slate-200 p-3 rounded-lg bg-white">
                            <h6 className="font-bold text-xs text-slate-800 pb-1 border-b border-slate-100 flex items-center justify-between">
                              <span>{selectedMatchForVoting.away_team}</span>
                              <span className="text-[10px] text-slate-400 font-normal">
                                {votingCandidates.filter(c => c.team_name === selectedMatchForVoting.away_team).length} у списку
                              </span>
                            </h6>
                            {votingCandidates.filter(c => c.team_name === selectedMatchForVoting.away_team).length === 0 ? (
                              <div className="text-xs text-slate-400 py-2">Гравців не додано</div>
                            ) : (
                              <div className="space-y-1.5">
                                {votingCandidates.filter(c => c.team_name === selectedMatchForVoting.away_team).map((candidate) => (
                                  <div key={candidate.id} className={`flex items-center justify-between gap-2 p-1.5 border rounded-md text-xs transition-all ${
                                    candidate.is_hidden ? "bg-amber-50/70 border-amber-200 text-slate-400" : "bg-slate-50 border-slate-200"
                                  }`}>
                                    {editingCandidateId === candidate.id ? (
                                      <div className="flex items-center gap-1.5 w-full">
                                        <Input
                                          value={editingCandidateName}
                                          onChange={(e) => setEditingCandidateName(e.target.value)}
                                          className="border-slate-300 text-slate-900 rounded h-7 text-xs px-2 py-0.5 flex-1"
                                        />
                                        <Button size="sm" onClick={handleSaveEditCandidate} className="bg-slate-900 text-white text-[10px] h-7 px-2">Зберегти</Button>
                                        <Button size="sm" variant="outline" onClick={() => setEditingCandidateId(null)} className="h-7 px-2 text-[10px]">Скасувати</Button>
                                      </div>
                                    ) : (
                                      <>
                                        <span className={`font-medium ${candidate.is_hidden ? "line-through text-slate-400" : "text-slate-900"}`}>
                                          {candidate.player_name}
                                          {candidate.is_hidden && <span className="no-underline text-[9px] font-bold text-amber-700 ml-1.5">(Прихований)</span>}
                                        </span>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <span className="text-[10px] text-slate-500 font-semibold mr-0.5">{candidate.votes || 0} гол.</span>
                                          
                                          {/* Toggle Visibility Button */}
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleToggleCandidateVisibility(candidate.id, !!candidate.is_hidden)}
                                            className={`h-6 w-6 p-0 border ${
                                              candidate.is_hidden
                                                ? "bg-amber-100 border-amber-300 text-amber-800 hover:bg-amber-200"
                                                : "border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                            }`}
                                            type="button"
                                            title={candidate.is_hidden ? "Показати у голосуванні" : "Приховати з голосування"}
                                          >
                                            {candidate.is_hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                          </Button>

                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleStartEditCandidate(candidate)}
                                            className="h-6 w-6 p-0 border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                            type="button"
                                          >
                                            <Edit className="h-3 w-3" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            onClick={() => handleDeleteCandidate(candidate.id)}
                                            className="h-6 w-6 p-0 bg-red-50 border border-red-200 text-red-600 hover:bg-red-100"
                                            type="button"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </Button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 text-center text-slate-400">
                      <Star className="h-10 w-10 mx-auto mb-2 text-slate-300" />
                      Будь ласка, оберіть матч зі списку ліворуч, щоб розпочати налаштування голосування.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </TabsContent>

        {isMainAdmin && (
          <TabsContent value="organizers" className="space-y-4">
            <OrganizersModule
              championships={championships}
              organizers={organizers}
              form={organizerForm}
              setForm={setOrganizerForm}
              editing={editingOrganizer}
              setEditing={setEditingOrganizer}
              loading={loading}
              notice={organizerNotice}
              onSubmit={handleOrganizerSubmit}
              onDelete={handleDeleteOrganizer}
              onToggleChampionship={toggleOrganizerChampionship}
            />
          </TabsContent>
        )}

        <TabsContent value="shop" className="space-y-4">
          {!isMainAdmin && (
            <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="text-xs text-blue-900 leading-relaxed">
                <span className="font-extrabold block text-sm mb-0.5">Подача оголошення на сайт</span>
                Заповніть форму нижче, щоб подати оголошення. Після відправки ваше оголошення пройде перевірку головним адміністратором і буде публічно відображено у розділі <span className="font-bold">«Оголошення»</span> на сайті.
              </div>
            </div>
          )}

          <form onSubmit={handleProductSubmit} className="bg-white p-4 sm:p-6 border border-slate-200 rounded-xl space-y-4 shadow-xs">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[var(--lg-blue)]" />
              {isMainAdmin
                ? editingProduct
                  ? "Редагування позиції в магазині / оголошеннях"
                  : "Додавання нового товару або оголошення"
                : "Подати нове оголошення"}
            </h3>
            
            <div className="grid gap-4 sm:grid-cols-2">
              {isMainAdmin && (
                <div className="space-y-2 sm:col-span-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
                  <Label className="text-slate-800 font-extrabold text-xs">
                    Тип публікації
                  </Label>
                  <div className="flex items-center gap-4 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                      <input
                        type="radio"
                        name="product_type"
                        checked={productForm.is_official === true}
                        onChange={() => setProductForm({ ...productForm, is_official: true })}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                      <span>Офіційний товар KS Shop (Тільки Адмін)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                      <input
                        type="radio"
                        name="product_type"
                        checked={productForm.is_official === false}
                        onChange={() => setProductForm({ ...productForm, is_official: false })}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                      <span>Оголошення від користувача / організатора</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="product-title" className="text-slate-700 font-semibold text-xs">
                  {isMainAdmin ? "Назва товару / оголошення" : "Заголовок оголошення"}
                </Label>
                <Input
                  id="product-title"
                  value={productForm.title}
                  onChange={(e) => setProductForm({ ...productForm, title: e.target.value })}
                  placeholder={isMainAdmin ? "Наприклад: Офіційний М'яч KS LIGA Pro 2025" : "Наприклад: Продам комплекти футбольної форми / буци"}
                  className="glass-input text-sm h-10 px-4"
                  required
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="product-description" className="text-slate-700 font-semibold text-xs">
                  Опис та деталі
                </Label>
                <textarea
                  id="product-description"
                  rows={3}
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  placeholder="Детальний опис, стан, розміри, характеристики..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="product-price" className="text-slate-700 font-semibold text-xs">
                  Ціна (грн)
                </Label>
                <Input
                  id="product-price"
                  type="number"
                  step="0.01"
                  value={productForm.price}
                  onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                  placeholder="1490"
                  className="glass-input text-sm h-10 px-4"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="product-old-price" className="text-slate-700 font-semibold text-xs">
                  Стара ціна (грн, необов'язково)
                </Label>
                <Input
                  id="product-old-price"
                  type="number"
                  step="0.01"
                  value={productForm.old_price}
                  onChange={(e) => setProductForm({ ...productForm, old_price: e.target.value })}
                  placeholder="1800"
                  className="glass-input text-sm h-10 px-4"
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="product-images" className="text-slate-700 font-semibold text-xs">
                  Посилання на фотографії (URL через кому або з нового рядка)
                </Label>
                <textarea
                  id="product-images"
                  rows={2}
                  value={productForm.images}
                  onChange={(e) => setProductForm({ ...productForm, images: e.target.value })}
                  placeholder="https://images.unsplash.com/photo-1, https://images.unsplash.com/photo-2"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 font-mono focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="product-badge" className="text-slate-700 font-semibold text-xs">
                  Бейдж (напр: ХІТ, НОВИНКА, ЗНИЖКА, ТОП)
                </Label>
                <Input
                  id="product-badge"
                  value={productForm.badge}
                  onChange={(e) => setProductForm({ ...productForm, badge: e.target.value })}
                  placeholder="ХІТ"
                  className="glass-input text-sm h-10 px-4"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="product-instagram" className="text-slate-700 font-semibold text-xs">
                  Instagram сторінка або контакт для замовлень (напр: @ваш_акаунт або посилання)
                </Label>
                <Input
                  id="product-instagram"
                  value={productForm.instagram_url}
                  onChange={(e) => setProductForm({ ...productForm, instagram_url: e.target.value })}
                  placeholder="@ваш_instagram або https://instagram.com/..."
                  className="glass-input text-sm h-10 px-4 font-mono text-xs"
                />
              </div>

              {isMainAdmin && (
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="product-author" className="text-slate-700 font-semibold text-xs">
                    Автор / Джерело (напр: KS LIGA, Організатор)
                  </Label>
                  <Input
                    id="product-author"
                    value={productForm.author_name}
                    onChange={(e) => setProductForm({ ...productForm, author_name: e.target.value })}
                    placeholder="KS LIGA"
                    className="glass-input text-sm h-10 px-4"
                  />
                </div>
              )}

              <div className="space-y-2 sm:col-span-2 flex items-center gap-3 pt-1">
                <input
                  type="checkbox"
                  id="product-available"
                  checked={productForm.is_available}
                  onChange={(e) => setProductForm({ ...productForm, is_available: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <Label htmlFor="product-available" className="text-slate-800 font-semibold text-xs cursor-pointer">
                  Товар у наявності (показувати зелений бейдж "В наявності")
                </Label>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="submit" disabled={loading} className="ios-btn-primary text-xs font-bold h-10 px-6">
                {editingProduct
                  ? "Зберегти зміни"
                  : isMainAdmin
                  ? "Додати позицію"
                  : "Надіслати оголошення на перевірку"}
              </Button>
              {editingProduct && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingProduct(null)
                    setProductForm({
                      title: "",
                      description: "",
                      price: "",
                      old_price: "",
                      images: "",
                      badge: "ХІТ",
                      instagram_url: "https://www.instagram.com/ks_fan.shop/",
                      is_available: true,
                      is_official: true,
                      author_name: "",
                    })
                  }}
                  className="border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg h-10 px-4"
                >
                  Скасувати
                </Button>
              )}
            </div>
          </form>

          {/* Admin Filter Bar */}
          {isMainAdmin && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2 scrollbar-none">
              <button
                type="button"
                onClick={() => setAdminShopFilter("all")}
                className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  adminShopFilter === "all" ? "bg-slate-900 text-white shadow-xs" : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                Всі ({products.length})
              </button>
              <button
                type="button"
                onClick={() => setAdminShopFilter("pending")}
                className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  adminShopFilter === "pending" ? "bg-amber-600 text-white shadow-xs" : "bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100"
                }`}
              >
                <span>На затвердження</span>
                {products.filter((p) => p.is_approved === false).length > 0 && (
                  <span className="bg-amber-400 text-slate-900 text-[10px] font-black px-1.5 py-0.2 rounded-full">
                    {products.filter((p) => p.is_approved === false).length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setAdminShopFilter("official")}
                className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  adminShopFilter === "official" ? "bg-blue-600 text-white shadow-xs" : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                Офіційний магазин ({products.filter((p) => p.is_official !== false).length})
              </button>
              <button
                type="button"
                onClick={() => setAdminShopFilter("approved_announcements")}
                className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  adminShopFilter === "approved_announcements" ? "bg-blue-600 text-white shadow-xs" : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                Затверджені оголошення ({products.filter((p) => p.is_official === false && p.is_approved === true).length})
              </button>
            </div>
          )}

          {/* List of products & announcements */}
          <div className="space-y-3">
            {(() => {
              const filteredList = products.filter((prod) => {
                if (!isMainAdmin) {
                  // Organizers ONLY see items they submitted
                  if (!organizerName) return false
                  return (prod.author_name || "").trim().toLowerCase() === organizerName.trim().toLowerCase()
                }
                if (adminShopFilter === "official") return prod.is_official !== false
                if (adminShopFilter === "pending") return prod.is_approved === false
                if (adminShopFilter === "approved_announcements") return prod.is_official === false && prod.is_approved === true
                return true
              })

              if (filteredList.length === 0) {
                return (
                  <div className="text-center py-12 text-slate-500 bg-white border border-slate-200 rounded-xl text-xs font-medium">
                    Немає позицій у цьому розділі.
                  </div>
                )
              }

              return filteredList.map((prod) => (
                <div
                  key={prod.id}
                  className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 bg-white border rounded-xl shadow-xs transition-all ${
                    prod.is_approved === false ? "border-amber-300 bg-amber-50/30" : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 shrink-0 overflow-hidden relative">
                      <SafeImage
                        loading="lazy"
                        src={prod.images && prod.images.length > 0 ? prod.images[0] : "/placeholder.svg"}
                        alt={prod.title}
                        width={64}
                        height={64}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm truncate">{prod.title}</span>

                        {/* Official vs Announcement Badge */}
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                          prod.is_official !== false
                            ? "bg-blue-100 text-blue-800 border-blue-200"
                            : "bg-purple-100 text-purple-800 border-purple-200"
                        }`}>
                          {prod.is_official !== false ? "Офіційний KS Shop" : "Оголошення"}
                        </span>

                        {/* Approval Status Badge */}
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                          prod.is_approved === false
                            ? "bg-amber-100 text-amber-800 border-amber-300 animate-pulse"
                            : "bg-emerald-100 text-emerald-800 border-emerald-200"
                        }`}>
                          {prod.is_approved === false ? "На затвердженні" : "Опубліковано"}
                        </span>

                        {prod.badge && (
                          <span className="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full border border-amber-200">
                            {prod.badge}
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-600 font-semibold flex items-center gap-2 flex-wrap">
                        <span className="text-blue-600 font-extrabold text-sm">{prod.price} грн</span>
                        {prod.old_price && (
                          <span className="line-through text-slate-400 text-xs">{prod.old_price} грн</span>
                        )}
                        <span className="text-slate-300">|</span>
                        <span className="text-slate-500 text-[11px]">Додав: <strong className="text-slate-800">{prod.author_name || "Організатор"}</strong></span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end flex-wrap">
                    {/* Approve Button for Admin */}
                    {isMainAdmin && prod.is_approved === false && (
                      <Button
                        size="sm"
                        onClick={() => handleApproveProduct(prod)}
                        disabled={loading}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold h-9 px-3.5 rounded-lg shadow-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="h-4 w-4" />
                        <span>Схвалити</span>
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleProductAvailability(prod)}
                      className={`text-xs h-9 px-3 ${
                        prod.is_available ? "text-amber-700 border-amber-200 bg-amber-50" : "text-emerald-700 border-emerald-200 bg-emerald-50"
                      }`}
                    >
                      {prod.is_available ? "Немає в наявності" : "В наявності"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingProduct(prod)
                        setProductForm({
                          title: prod.title,
                          description: prod.description,
                          price: prod.price.toString(),
                          old_price: prod.old_price ? prod.old_price.toString() : "",
                          images: prod.images ? prod.images.join("\n") : "",
                          badge: prod.badge || "",
                          instagram_url: prod.instagram_url || "https://www.instagram.com/ks_fan.shop/",
                          is_available: prod.is_available,
                          is_official: prod.is_official !== false,
                          author_name: prod.author_name || "",
                        })
                      }}
                      className="border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg h-9 px-3"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleDeleteProduct(prod.id)}
                      className="bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 rounded-lg h-9 px-3"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            })()}
          </div>
        </TabsContent>

        {isMainAdmin && (
          <>
        <TabsContent value="analytics" className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 bg-white border border-slate-200 rounded-2xl shadow-xs">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-blue-600" />
                Статистика відвідувань сайту
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Точні сесії, переходи між розділами та активний час користувачів
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold">
                <span className="text-emerald-700 flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  Фоновий режим та адмін-панель не враховуються
                </span>
                {analyticsUpdatedAt && (
                  <span className="text-slate-400">
                    Оновлено о {analyticsUpdatedAt.toLocaleTimeString("uk-UA", { timeZone: TOURNAMENT_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} за Києвом
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              {/* Timeframe Selector */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <Button
                  size="sm"
                  variant={analyticsPeriod === "24h" ? "default" : "ghost"}
                  onClick={() => setAnalyticsPeriod("24h")}
                  className={`h-8 text-xs font-semibold px-3 rounded-lg cursor-pointer ${analyticsPeriod === "24h" ? "bg-blue-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"}`}
                >
                  24 години
                </Button>
                <Button
                  size="sm"
                  variant={analyticsPeriod === "7d" ? "default" : "ghost"}
                  onClick={() => setAnalyticsPeriod("7d")}
                  className={`h-8 text-xs font-semibold px-3 rounded-lg cursor-pointer ${analyticsPeriod === "7d" ? "bg-blue-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"}`}
                >
                  7 днів
                </Button>
                <Button
                  size="sm"
                  variant={analyticsPeriod === "30d" ? "default" : "ghost"}
                  onClick={() => setAnalyticsPeriod("30d")}
                  className={`h-8 text-xs font-semibold px-3 rounded-lg cursor-pointer ${analyticsPeriod === "30d" ? "bg-blue-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"}`}
                >
                  30 днів
                </Button>
              </div>

              {/* Manual Refresh */}
              <Button
                size="sm"
                variant="outline"
                onClick={() => void loadAnalytics()}
                disabled={analyticsLoading}
                className="h-8 text-xs font-semibold px-3 rounded-lg border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-300 cursor-pointer"
              >
                <RotateCw className={`w-3.5 h-3.5 mr-1 ${analyticsLoading ? "animate-spin" : ""}`} />
                {analyticsLoading ? "Рахуємо…" : "Оновити"}
              </Button>
            </div>
          </div>

          {analyticsError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{analyticsError}</span>
            </div>
          )}

          {/* Metric Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Unique Visitors */}
            <div className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Унікальні сесії
                </span>
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-3xl font-black text-slate-900">
                  {analyticsSummary.uniqueSessions}
                </span>
                <span className="text-xs text-slate-400 block mt-0.5">
                  нова сесія після 30 хв бездіяльності
                </span>
              </div>
            </div>

            {/* Card 2: Total Page Views */}
            <div className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Перегляди розділів
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Eye className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-3xl font-black text-slate-900">
                  {analyticsSummary.totalPageViewsDisplay}
                </span>
                <span className="text-xs text-slate-400 block mt-0.5">
                  точна кількість без вибірки
                </span>
              </div>
            </div>

            {/* Card 3: Avg Time Spent */}
            <div className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Сер. активний час
                </span>
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Hourglass className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-3xl font-black text-slate-900">
                  {formatAnalyticsDuration(analyticsSummary.avgDurationSeconds)}
                </span>
                <span className="text-xs text-slate-400 block mt-0.5">
                  на одне відкриття розділу
                </span>
              </div>
            </div>

            {/* Card 4: Views per Session */}
            <div className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Розділів за сесію
                </span>
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <BarChart3 className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3">
                <span className="text-3xl font-black text-slate-900">
                  {analyticsSummary.viewsPerSession.toLocaleString("uk-UA", { maximumFractionDigits: 1 })}
                </span>
                <span className="text-xs text-slate-400 block mt-0.5">
                  у середньому на одну сесію
                </span>
              </div>
            </div>
          </div>

          {/* Detailed Breakdown Table */}
          <div className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-base">Розподіл за розділами сайту</h4>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Загальний активний час: {formatAnalyticsDuration(analyticsSummary.totalActiveSeconds)}
                </p>
              </div>
              {analyticsSummary.tabBreakdown[0] && (
                <span className="inline-flex w-fit items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                  <Trophy className="h-3 w-3" />
                  Лідер: {ANALYTICS_SECTION_NAMES[analyticsSummary.tabBreakdown[0].tab] || analyticsSummary.tabBreakdown[0].tab}
                </span>
              )}
            </div>
            <div className="space-y-3">
              {(() => {
                const breakdown = analyticsSummary.tabBreakdown
                if (breakdown.length === 0) {
                  return (
                    <div className="text-sm text-slate-500 py-8 text-center">
                      {analyticsLoading ? "Завантажуємо точну статистику…" : "Немає даних відвідувань за вибраний період"}
                    </div>
                  )
                }

                const totalViews = analyticsSummary.totalPageViews || 1

                return breakdown.map((entry) => {
                  const percent = Math.min(100, Math.max(0, Math.round((entry.views / totalViews) * 100)))

                  return (
                    <div key={entry.tab} className="space-y-1.5 p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="flex flex-col gap-1 text-xs font-semibold sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-slate-900">{ANALYTICS_SECTION_NAMES[entry.tab] || entry.tab}</span>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                          <span>{entry.views.toLocaleString("uk-UA")} переглядів ({percent}%)</span>
                          <span aria-hidden="true">•</span>
                          <span>{entry.uniqueSessions.toLocaleString("uk-UA")} сесій</span>
                          <span aria-hidden="true">•</span>
                          <span>Сер. час: {formatAnalyticsDuration(entry.avgDurationSeconds)}</span>
                        </div>
                      </div>
                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-blue-600 h-full rounded-full transition-all duration-500"
                          style={{ width: `${percent}%` }}
                        ></div>
                      </div>
                    </div>
                  )
                })
              })()}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="logs" className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 bg-white border border-slate-200 rounded-2xl shadow-xs">
            <div>
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Activity className="w-5 h-5 text-blue-600" />
                Журнал дій організаторів
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Повний лог усіх змін, створень та видалень на сайті
              </p>
            </div>

            {/* Filters & Search & Clear Button */}
            <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-44">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <Input
                  value={logsSearchTerm}
                  onChange={(e) => setLogsSearchTerm(e.target.value)}
                  placeholder="Пошук у логах..."
                  className="pl-9 bg-slate-50 border-slate-200 rounded-xl h-9 text-xs"
                />
              </div>

              <Select value={logsFilterOrganizer} onValueChange={setLogsFilterOrganizer}>
                <SelectTrigger className="w-full sm:w-40 bg-slate-50 border-slate-200 rounded-xl h-9 text-xs text-slate-900">
                  <SelectValue placeholder="Всі організатори" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Всі організатори</SelectItem>
                  {Array.from(new Set(organizerLogs.map((l) => l.organizer_name))).map((org) => (
                    <SelectItem key={org} value={org}>
                      {org}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={handleClearLogs}
                disabled={loading || organizerLogs.length === 0}
                className="h-9 px-3 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 w-full sm:w-auto shrink-0 transition-all cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Очистити журнал</span>
              </Button>
            </div>
          </div>

          {/* Logs List */}
          <div className="p-5 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-3">
            {(() => {
              const filtered = organizerLogs.filter((log) => {
                const matchSearch =
                  !logsSearchTerm ||
                  log.description.toLowerCase().includes(logsSearchTerm.toLowerCase()) ||
                  log.organizer_name.toLowerCase().includes(logsSearchTerm.toLowerCase())
                const matchOrg = logsFilterOrganizer === "all" || log.organizer_name === logsFilterOrganizer
                return matchSearch && matchOrg
              })

              if (filtered.length === 0) {
                return (
                  <div className="text-center py-12 text-slate-500 text-sm">
                    Журнал порожній або за запитом нічого не знайдено.
                  </div>
                )
              }

              const getActionBadge = (actionType: string) => {
                if (actionType.startsWith("create")) {
                  return "bg-emerald-50 text-emerald-700 border-emerald-200"
                }
                if (actionType.startsWith("update")) {
                  return "bg-blue-50 text-blue-700 border-blue-200"
                }
                if (actionType.startsWith("delete")) {
                  return "bg-red-50 text-red-700 border-red-200"
                }
                if (actionType === "login") {
                  return "bg-purple-50 text-purple-700 border-purple-200"
                }
                return "bg-slate-100 text-slate-700 border-slate-200"
              }

              return filtered.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50/70 border border-slate-200/80 rounded-xl hover:border-slate-300 transition-all"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                      {log.organizer_name.includes("Головний") ? (
                        <Crown className="w-4 h-4" />
                      ) : (
                        <UserCheck className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm">
                          {log.organizer_name}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getActionBadge(
                            log.action_type
                          )}`}
                        >
                          {log.action_type}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 font-medium mt-1">
                        {log.description}
                      </p>
                    </div>
                  </div>

                  <span className="text-[11px] text-slate-400 font-mono shrink-0 self-end sm:self-center">
                    {formatDateTimeForViewer(log.created_at, "uk-UA", TOURNAMENT_TIME_ZONE)}
                  </span>
                </div>
              ))
            })()}
          </div>
        </TabsContent>

      </>
    )}
  </Tabs>
    </div>
  )
}
