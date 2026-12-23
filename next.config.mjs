/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Match named bulk crawlers only. Search, social previews and broadcast clients stay on normal routes.
  async redirects() {
    return ["/players/:id", "/teams/:id", "/matches/:id", "/obs/:path*"].map((source) => ({
      source,
      has: [{ type: "header", key: "user-agent", value: ".*(?:GPTBot|ClaudeBot|CCBot|Bytespider|Amazonbot|meta-externalagent|AhrefsBot|SemrushBot)(?:[/; )].*|$)" }],
      destination: "/robots.txt",
      permanent: false,
    }))
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ]
  },
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [60, 75, 85],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "ksliga.com" },
      { protocol: "https", hostname: "imgpx.com", port: "", pathname: "/**" },
      { protocol: "https", hostname: "kdfa.if.ua", port: "", pathname: "/storage/teams/**" },
      {
        protocol: "https",
        hostname: "tkshtyrfwvihpzsnbmvx.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
}

export default nextConfig
