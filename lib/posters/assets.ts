export function getPosterUpstream(source: string): string | null {
  let url: URL
  try {
    url = new URL(source)
  } catch {
    return null
  }

  if (url.protocol !== "https:" || url.port || url.username || url.password) return null
  const supported = url.hostname === "imgpx.com"
    || (url.hostname === "kdfa.if.ua" && url.pathname.startsWith("/storage/teams/"))
  if (!supported) return null

  // Fragments do not identify a different image and are not sent upstream.
  url.hash = ""
  return url.href
}

/** Use the existing same-origin optimizer for badge providers without canvas CORS. */
export function getPosterLogoSource(source: string, width: 256 | 828 | 1920 = 256): string {
  const upstream = getPosterUpstream(source)
  if (!upstream) return source
  return `/_next/image?url=${encodeURIComponent(upstream)}&w=${width}&q=85`
}
