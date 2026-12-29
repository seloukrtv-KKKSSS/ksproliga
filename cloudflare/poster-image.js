import { getPosterUpstream } from "../lib/posters/assets.ts"

// Archived KDFA paths and an expired Facebook URL still used in old tournaments.
// Match only these specific files so custom links remain untouched.
const replacements = new Map([
  ["kdfa.if.ua/storage/teams/174/team-logo-174.png", "vykhor"],
  ["kdfa.if.ua/storage/clubs/32/club-logo-32.png", "fk-vilkhivtsi"],
  ["kdfa.if.ua/storage/teams/58/team-logo-58.png", "fk-sniatyn"],
  ["kdfa.if.ua/storage/teams/196/team-logo-196.png", "fk-zbora"],
  ["kdfa.if.ua/storage/teams/76/team-logo-76.png", "kremin-pistyn"],
  ["scontent-waw2-1.xx.fbcdn.net/v/t39.30808-6/326698072_732274934915517_3655015024054881084_n.jpg", "metalist-if"],
])

// The static export has no Next image server. Serve the original raster on
// our origin so the canvas stays exportable even without upstream CORS.
export async function posterImage(url, method, assets, fetchImage = fetch) {
  const source = getPosterUpstream(url.searchParams.get("url") || "")
  if (!source) return new Response(null, { status: 400 })

  try {
    // imgpx rejects Worker requests. Ship known team and sponsor files
    // with the site and only fetch upstream for newly added URLs.
    const logo = /^https:\/\/imgpx\.com\/([a-zA-Z0-9]+\.(?:webp|jpg|png))$/.exec(source)
    if (logo) {
      const local = new URL("/images/poster-logos/" + logo[1], url)
      const bundled = await assets.fetch(new Request(local, { method }))
      if (bundled.status === 200) return bundled
    }
    const signal = AbortSignal.timeout(6000)
    const original = new URL(source)
    const replacement = replacements.get(original.hostname + original.pathname)
    let target = replacement ? "https://oxcore.if.ua/logos/" + replacement + ".png" : source
    let response
    for (let hop = 0; ; hop++) {
      if (new URL(target).hostname === url.hostname) return new Response(null, { status: 400 })
      response = await fetchImage(target, { method, redirect: "manual", signal })
      if (![301, 302, 303, 307, 308].includes(response.status)) break
      await response.body?.cancel()
      const location = response.headers.get("location")
      if (!location || hop >= 3) return new Response(null, { status: 502 })
      target = getPosterUpstream(new URL(location, target).href)
      if (!target) return new Response(null, { status: 400 })
    }
    const limit = 8 * 1024 * 1024
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()
    if (response.status !== 200 || Number(response.headers.get("content-length")) > limit || !/^image\/(png|jpeg|webp|gif|avif)$/.test(type)) {
      await response.body?.cancel()
      return new Response(null, { status: 502 })
    }
    const chunks = []
    if (method !== "HEAD" && response.body) {
      let size = 0
      for await (const chunk of response.body) {
        size += chunk.byteLength
        if (size > limit) return new Response(null, { status: 413 })
        chunks.push(chunk)
      }
    }
    return new Response(method === "HEAD" ? null : new Blob(chunks), {
      headers: {
        "Content-Type": type,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    })
  } catch {
    return new Response(null, { status: 502 })
  }
}
