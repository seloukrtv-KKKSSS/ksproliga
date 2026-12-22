"use client"

import { useEffect, useState } from "react"

// ISR provides a complete first paint. Only a visible, stale page needs a
// browser refresh. No interval, router.refresh() or per-view Vercel function.
export function useDetailSnapshot<T>(
  initial: T,
  id: number,
  generatedAt: number,
  maxAgeMs: number,
  load: (id: number) => Promise<T | null>,
) {
  const [update, setUpdate] = useState<{ id: number; generatedAt: number; data: T | null }>()
  useEffect(() => {
    let disposed = false
    let busy = false
    let lastRead = Math.min(generatedAt, Date.now())
    async function refresh() {
      if (busy || document.hidden || Date.now() - lastRead < maxAgeMs) return
      busy = true
      try {
        const data = await load(id)
        lastRead = Date.now()
        if (!disposed) setUpdate({ id, generatedAt, data })
      } catch (error) {
        // Keep the last working page if the visitor loses connectivity.
        console.warn("Could not refresh public league data", error)
      } finally {
        busy = false
      }
    }
    void refresh()
    document.addEventListener("visibilitychange", refresh)
    window.addEventListener("online", refresh)
    return () => {
      disposed = true
      document.removeEventListener("visibilitychange", refresh)
      window.removeEventListener("online", refresh)
    }
  }, [id, generatedAt, maxAgeMs, load])
  return update?.id === id && update.generatedAt === generatedAt ? update.data : initial
}
