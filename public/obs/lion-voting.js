/* Standalone CEF display: no React, animation or render loop. */
(function () {
  "use strict"

  var widget = document.getElementById("widget")
  if (!widget) return

  var interval = Number(widget.getAttribute("data-refresh-ms")) || 5000
  var endpoint = "/obs/lion-voting/data?matchId=" + widget.getAttribute("data-match-id")
  var origin = decodeURIComponent(widget.getAttribute("data-origin") || "")
  var key = decodeURIComponent(widget.getAttribute("data-public-key") || "")
  var id = widget.getAttribute("data-match-id")
  var directUrl = origin && key ? origin + "/rest/v1/rpc/lion_overlay?p_match_id=" + id : ""
  var retryDirectAt = 0
  var phase = ""
  var idle = false
  var listening = false
  var client = null
  var channel = null
  var loadingSDK = false
  var changed = false
  var matchLabel = document.getElementById("match-label")
  var totalLabel = document.getElementById("total-votes")
  var empty = document.getElementById("empty-state")
  var status = document.getElementById("sync-status")
  var rows = Array.prototype.map.call(widget.querySelectorAll("[data-row]"), function (row) {
    var fields = {}
    Array.prototype.forEach.call(row.querySelectorAll("[data-field]"), function (field) {
      fields[field.getAttribute("data-field")] = field
    })
    return { element: row, fields: fields }
  })
  var timer = null
  var request = null
  var active = true
  var hasSnapshot = false
  var etag = ""
  var failures = 0

  function text(element, value) {
    if (element.textContent !== value) element.textContent = value
  }

  function hidden(element, value) {
    if (element.hidden !== value) element.hidden = value
  }

  function connection(label, state) {
    text(status, label)
    if (status.getAttribute("data-state") !== state) status.setAttribute("data-state", state)
  }

  function votesLabel(votes) {
    var lastTwo = votes % 100
    var last = votes % 10
    if (lastTwo >= 11 && lastTwo <= 14) return votes + " голосів"
    if (last === 1) return votes + " голос"
    if (last >= 2 && last <= 4) return votes + " голоси"
    return votes + " голосів"
  }

  function validSnapshot(data) {
    return data && typeof data.homeTeam === "string" && typeof data.awayTeam === "string"
      && Number.isSafeInteger(data.totalVotes) && data.totalVotes >= 0
      && Array.isArray(data.leaders) && data.leaders.length <= 3
      && data.leaders.every(function (candidate) {
        return candidate && Number.isSafeInteger(candidate.id) && candidate.id > 0
          && typeof candidate.playerName === "string" && typeof candidate.teamName === "string"
          && Number.isSafeInteger(candidate.votes) && candidate.votes >= 0
          && Number.isInteger(candidate.percent) && candidate.percent >= 0 && candidate.percent <= 100
      })
  }

  function render(data) {
    text(matchLabel, data.homeTeam + " — " + data.awayTeam)
    text(totalLabel, String(data.totalVotes))
    rows.forEach(function (row, index) {
      var candidate = data.leaders[index]
      if (!candidate) {
        hidden(row.element, true)
        return
      }
      var fields = row.fields
      text(fields.name, candidate.playerName)
      text(fields.team, candidate.teamName)
      text(fields.percent, candidate.percent + "%")
      text(fields.votes, votesLabel(candidate.votes))
      var width = candidate.percent + "%"
      if (fields.bar.style.width !== width) fields.bar.style.width = width
      hidden(row.element, false)
    })
    text(empty, "Очікуємо кандидатів")
    hidden(empty, data.leaders.length > 0)
  }

  function clearTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function schedule(delay) {
    clearTimer()
    if (active && navigator.onLine !== false) timer = setTimeout(refresh, delay)
  }

  function disconnect() {
    var previous = channel
    channel = null
    listening = false
    if (previous) void client.removeChannel(previous)
  }

  // Closed displays stop sampling. A reopened poll or corrected result wakes the display.
  function watchChanges() {
    if (!active || !idle || channel || loadingSDK || navigator.onLine === false) return
    if (!window.supabase) {
      loadingSDK = true
      var script = document.createElement("script")
      script.src = "/obs/sdk"
      script.onload = function () {
        loadingSDK = false
        if (window.supabase) watchChanges()
      }
      script.onerror = function () { loadingSDK = false }
      document.head.appendChild(script)
      return
    }
    try {
      if (!client) client = window.supabase.createClient(origin, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
      var current = client.channel("overlay-" + id)
      channel = current
      function wake() {
        if (current !== channel || !active) return
        if (request) changed = true
        else schedule(250)
      }
      var tables = ["match_votings", "voting_candidates"]
      tables.forEach(function (table) {
        current.on("postgres_changes", { event: "*", schema: "public", table: table, filter: "match_id=eq." + id }, wake)
      })
      current.subscribe(function (state) {
        if (current !== channel) return
        listening = state === "SUBSCRIBED"
        if (listening) wake() // close the gap between the first read and subscription
        else schedule(60000)
      })
    } catch {
      disconnect()
    }
  }

  async function refresh() {
    if (!active || request || navigator.onLine === false) return
    clearTimer()
    var current = new AbortController()
    request = current
    var timeout = setTimeout(function () { current.abort() }, 10000)
    var responseStatus = 0
    var direct = directUrl && Date.now() >= retryDirectAt
    var nextDelay = interval

    try {
      var headers = { Accept: "application/json" }
      if (direct) headers.apikey = key
      else if (etag) headers["If-None-Match"] = etag
      var response = await fetch(direct ? directUrl : endpoint, {
        headers: headers,
        cache: "no-store",
        credentials: "omit",
        signal: current.signal,
      })
      if (!active || request !== current) return
      responseStatus = response.status
      if (response.status === 304 && hasSnapshot) {
        // No JSON parsing or candidate DOM writes when the result is unchanged.
        failures = 0
      } else {
        if (!response.ok) throw new Error("Snapshot unavailable")
        var data = await response.json()
        if (!active || request !== current) return
        if (!validSnapshot(data)) throw new Error("Invalid snapshot")
        phase = data.phase
        idle = direct && (data.phase === "closed" || data.phase === "waiting" || data.phase === "scheduled")
        if (idle) {
          nextDelay = 60000
          if (data.phase === "scheduled") nextDelay = Math.min(listening ? 2147483647 : 60000, Math.max(1000, data.startIn * 1000))
          watchChanges()
          if (listening && data.phase !== "scheduled") nextDelay = null
        } else {
          disconnect()
        }
        render(data)
        hasSnapshot = true
        etag = response.headers.get("ETag") || ""
        failures = 0
      }
      connection(idle ? (phase === "closed" ? "ЗАВЕРШЕНО" : "ОЧІКУВАННЯ") : "НАЖИВО", "live")
    } catch {
      if (!active || request !== current) return
      // Networks that filter Supabase can still use the same-origin endpoint.
      if (direct) {
        retryDirectAt = Date.now() + 60000
        changed = true
        return
      }
      failures += 1
      // Never replace a previously displayed result with zeros or demo data.
      if (!hasSnapshot) {
        text(empty, responseStatus === 404 ? "Матч не знайдено" : "Очікуємо з’єднання…")
        connection("НЕМАЄ ДАНИХ", "stale")
      } else if (failures >= 2) {
        connection("НЕМАЄ ЗВ’ЯЗКУ", "stale")
      }
    } finally {
      clearTimeout(timeout)
      if (request === current) {
        request = null
        // One request at a time; bounded backoff also limits work during outages.
        if (changed) {
          changed = false
          schedule(250)
        } else if (failures) schedule(Math.min(60000, interval * Math.pow(2, Math.min(failures, 5))))
        else if (nextDelay !== null) schedule(nextDelay)
      }
    }
  }

  function offline() {
    disconnect()
    clearTimer()
    if (request) request.abort()
    connection("НЕМАЄ ЗВ’ЯЗКУ", "stale")
  }

  function stop() {
    active = false
    disconnect()
    clearTimer()
    if (request) request.abort()
    request = null
  }

  window.addEventListener("offline", offline)
  window.addEventListener("online", function () { void refresh() })
  window.addEventListener("pagehide", stop)
  window.addEventListener("pageshow", function () {
    if (!active) {
      active = true
      void refresh()
    }
  })
  // CEF can mark an offscreen broadcast source hidden while still capturing it.
  // Keep the low-frequency refresh running regardless of document.hidden.
  if (navigator.onLine === false) offline()
  else void refresh()
})()
