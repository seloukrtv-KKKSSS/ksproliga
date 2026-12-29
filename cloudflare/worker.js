import { posterImage } from "./poster-image.js"
import { GET as overlay } from "../app/obs/lion-voting/route"
import { GET as snapshot } from "../app/obs/lion-voting/data/route"

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/$/, "")
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405})
    if (path === "/poster-image") return posterImage(url, request.method, env.ASSETS)
    if (path === "/obs/lion-voting") return overlay(request)
    if (path === "/obs/lion-voting/data") return snapshot(request)
    if (path === "/obs/sdk") {
      url.pathname = "/obs/sdk.js"
      return env.ASSETS.fetch(new Request(url,request))
    }
    const match = /^\/(players|teams|matches)\/([1-9]\d{0,14})$/.exec(path)
    if (match) {
      const result = await fetch(env.NEXT_PUBLIC_SUPABASE_URL+"/rest/v1/"+match[1]+"?select=id&id=eq."+match[2],{
        headers:{apikey:env.NEXT_PUBLIC_SUPABASE_ANON_KEY}
      })
      if (!result.ok) return new Response("Unavailable",{status:503})
      if ((await result.json()).length) {
        url.pathname="/"+match[1]+"/latest"
        return env.ASSETS.fetch(new Request(url,request))
      }
    }
    return env.ASSETS.fetch(request)
  }
}
