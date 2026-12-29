import { getPosterUpstream } from "../lib/posters/assets.ts"

// The static export has no Next image server. Serve the original raster on
// our origin so the canvas stays exportable even without upstream CORS.
export async function posterImage(url, method, fetchImage = fetch) {
  const source = getPosterUpstream(url.searchParams.get("url") || "")
  if (!source || source.length > 2048) return new Response(null, { status: 400 })

  try {
    const response = await fetchImage(source, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    })
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()
    if (response.status !== 200 || !/^image\/(png|jpeg|webp|gif|avif)$/.test(type)) {
      await response.body?.cancel()
      return new Response(null, { status: 502 })
    }
    return new Response(method === "HEAD" ? null : response.body, {
      headers: {
        "Content-Type": type,
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    })
  } catch {
    return new Response(null, { status: 502 })
  }
}
