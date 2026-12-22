"use client"

import { useEffect, useState } from "react"
import { WifiOff } from "lucide-react"

export function PwaManager() {
  const [isOffline, setIsOffline] = useState(false)

  useEffect(() => {
    if (window.location.pathname.startsWith("/obs/")) return

    // Retire old per-device records even for returning offline users.
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("ks_arcade_") || [
          "ks_dino_highscore", "ks_snake_highscore", "ks_game_muted",
          "ks_player_name", "ks_games_muted", "ks_fm_unlocked", "fm_audio_muted",
          "ksliga_fm_current_user", "ksliga_fm_current_club",
        ].includes(key)) localStorage.removeItem(key)
      }
      sessionStorage.removeItem("ks_fm_unlocked")
    } catch { /* Storage may be disabled. */ }

    const syncConnection = () => setIsOffline(!navigator.onLine)
    syncConnection()

    window.addEventListener("online", syncConnection)
    window.addEventListener("offline", syncConnection)

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      })
    }

    return () => {
      window.removeEventListener("online", syncConnection)
      window.removeEventListener("offline", syncConnection)
    }
  }, [])

  if (!isOffline) return null

  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <WifiOff aria-hidden="true" />
      <span>Немає мережі. Доступний уже відкритий вміст.</span>
    </div>
  )
}
