"use client"

import { useEffect, useRef, useState, type ComponentProps } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { telegramPostStatus, telegramRequest, type TelegramPost, type TelegramPreview, type TelegramSettings, type TelegramSettingsResponse } from "@/lib/telegram-admin"
import { formatDateTimeForViewer } from "@/lib/match-utils"
import { MutationDialog } from "./mutation-dialog"

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Не вдалося виконати дію."
}

function Textarea(props: ComponentProps<"textarea">) {
  return <textarea className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-sky-600" {...props} />
}

function TelegramText({ text }: { text: string }) {
  return <div className="whitespace-pre-wrap break-words leading-relaxed">{text.split(/(\*\*[^*\n]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part,
  )}</div>
}

export function TelegramPostEditor({ matchId, onClose }: { matchId: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [preview, setPreview] = useState<TelegramPreview | null>(null)
  const [note, setNote] = useState("")
  const [custom, setCustom] = useState(false)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [retry, setRetry] = useState(false)

  useEffect(() => {
    dialog.current?.showModal()
    let current = true
    telegramRequest<TelegramPreview>("preview", { matchId }).then((data) => {
      if (!current) return
      setPreview(data)
      setNote(data.post?.note ?? "")
      setCustom(data.post?.custom_text != null)
      setText(data.post?.custom_text ?? data.text)
    }).catch((error) => { if (current) setNotice(errorText(error)) })
    return () => { current = false }
  }, [matchId])

  async function publish() {
    if (!preview) return
    setBusy(true)
    setNotice("")
    try {
      const updated = await telegramRequest<TelegramPreview>("publish", { matchId, channelId: preview.channelId, note, custom, text, retry })
      setPreview(updated)
      setRetry(false)
      setNotice(updated.post ? telegramPostStatus(updated.post) : "")
    } catch (error) {
      setNotice(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="telegram-editor-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/50 sm:p-6"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="telegram-editor-title" className="text-xl font-bold">Поділитися в Telegram</h2>
          {preview && <p className="text-sm text-slate-600">{preview.channelTitle}</p>}
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>Закрити</Button>
      </div>
      {!preview && !notice && <p role="status">Готуємо допис…</p>}
      {preview?.post?.deleted_at && <p role="status" className="text-sm">{telegramPostStatus(preview.post)}</p>}
      {preview && !preview.post?.deleted_at && (
        <div className="space-y-4">
          <div className="rounded-xl bg-sky-50 p-4 text-sm">
            <TelegramText text={custom ? text : [preview.text, note.trim()].filter(Boolean).join("\n\n")} />
            {preview.buttons.map((button) => <div key={button.url} className="mt-2 rounded-md bg-white py-2 text-center font-medium text-sky-800">{button.text}</div>)}
          </div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4 accent-sky-700" checked={custom} disabled={busy}
              onChange={(event) => {
                if (event.target.checked) setText([preview.text, note.trim()].filter(Boolean).join("\n\n"))
                setCustom(event.target.checked)
              }} />
            Редагувати весь текст вручну
          </label>
          {custom ? (
            <div className="space-y-2">
              <Label htmlFor="telegram-post-text">Текст публікації</Label>
              <Textarea id="telegram-post-text" rows={6} maxLength={3900} value={text} onChange={(event) => setText(event.target.value)} />
              <p className="text-xs text-slate-600">У ручному режимі сайт зберігає ваш текст після змін рахунку й голів. Для жирного тексту використовуйте **слова**.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="telegram-post-note">Додати до автоматичного тексту</Label>
              <Textarea id="telegram-post-note" rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
              <p className="text-xs text-slate-600">Примітка збережеться під час наступних автоматичних оновлень.</p>
            </div>
          )}
          {preview.post?.blocked && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-sky-700" checked={retry} onChange={(event) => setRetry(event.target.checked)} />
              {preview.post.message_id ? "Підтверджую повторну спробу оновлення" : "Перевірив канал і підтверджую, що цього допису там немає"}
            </label>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void publish()} disabled={busy || (custom && !text.trim()) || Boolean(preview.post?.blocked && !retry)}>
              {busy ? "Надсилаємо…" : preview.post?.message_id ? "Оновити пост" : "Опублікувати в канал"}
            </Button>
            {preview.post?.url && <a className="text-sm font-medium text-sky-800 underline" href={preview.post.url} target="_blank" rel="noopener noreferrer">Відкрити в Telegram</a>}
          </div>
        </div>
      )}
      {(notice || preview?.post?.error) && <p className="mt-4 text-sm text-slate-700" role="status">{notice || preview?.post?.error}</p>}
    </dialog>
  )
}

export function TelegramSettingsPanel({ onSaved }: { onSaved: () => void }) {
  const [data, setData] = useState<TelegramSettingsResponse | null>(null)
  const [target, setTarget] = useState("")
  const [token, setToken] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [retryPostId, setRetryPostId] = useState<number | null>(null)
  const [postToDelete, setPostToDelete] = useState<TelegramPost | null>(null)

  async function reload() {
    const next = await telegramRequest<TelegramSettingsResponse>("settings")
    setData(next)
    setTarget(next.settings.username ? "@" + next.settings.username : next.settings.id ?? "")
  }

  useEffect(() => {
    let current = true
    telegramRequest<TelegramSettingsResponse>("settings").then((next) => {
      if (!current) return
      setData(next)
      setTarget(next.settings.username ? "@" + next.settings.username : next.settings.id ?? "")
    }).catch((error) => { if (current) setNotice(errorText(error)) })
    return () => { current = false }
  }, [])

  function setSetting<K extends keyof TelegramSettings>(key: K, value: TelegramSettings[K]) {
    setData((previous) => previous ? { ...previous, settings: { ...previous.settings, [key]: value } } : previous)
  }

  async function submit(action: "save" | "check") {
    if (!data) return
    setBusy(true)
    setNotice("")
    try {
      const result = await telegramRequest<{ title: string; bot: string }>(action, { target, token, settings: data.settings, organizers: data.grants })
      if (action === "save") {
        setToken("")
        onSaved()
        await reload()
      }
      setNotice(action === "save" ? "Налаштування збережено для «" + result.title + "»." : "Бот @" + result.bot + " має право публікувати в «" + result.title + "».")
    } catch (error) {
      setNotice(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  async function retryPost(postId: number) {
    setBusy(true)
    setNotice("")
    try {
      await telegramRequest("retry", { postId, confirmed: true })
      setRetryPostId(null)
      await reload()
      setNotice("Статус повторної спроби оновлено в історії.")
    } catch (error) {
      setNotice(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  async function deletePost(postId: number, channelId: string) {
    const { deletedAt } = await telegramRequest<{ deletedAt: string }>("delete", { postId, channelId })
    setData((current) => current ? {
      ...current,
      history: current.history.map((post) => post.id === postId
        ? { ...post, deleted_at: deletedAt, url: null, blocked: true, error: null }
        : post),
    } : current)
    if (retryPostId === postId) setRetryPostId(null)
  }

  if (!data) return <p role="status" className="p-4 text-sm">{notice || "Завантажуємо налаштування Telegram…"}</p>
  const channelId = data.settings.id

  return (
    <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-6">
      <div>
        <h2 className="text-xl font-bold">Публікації в Telegram</h2>
        <p className="mt-1 text-sm text-slate-600">Додайте бота до адміністраторів каналу з правом публікації.</p>
      </div>
      <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void submit("save") }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="telegram-channel">Канал Telegram</Label>
            <Input id="telegram-channel" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="@ksliga або -100…" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="telegram-token">Токен бота</Label>
            <Input id="telegram-token" type="password" autoComplete="new-password" value={token} onChange={(event) => setToken(event.target.value)}
              placeholder={data.settings.id ? "Збережений у Supabase Vault" : "Токен від BotFather"} required={!data.settings.id} />
          </div>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          {([
            ["enabled", "Увімкнути канал"],
            ["results_enabled", "Публікація результатів"],
            ["announcements_enabled", "Автоматичні анонси трансляцій"],
            ["silent", "Публікації без звуку"],
          ] as const).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2">
              <input type="checkbox" className="size-4 accent-sky-700" checked={data.settings[key]} onChange={(event) => setSetting(key, event.target.checked)} />
              {label}
            </label>
          ))}
        </div>
        <fieldset className="space-y-2 border-t border-slate-200 pt-4">
          <legend className="font-semibold">Доступ організаторів</legend>
          {data.organizers.length === 0 && <p className="text-sm text-slate-600">Активних організаторів немає.</p>}
          {data.organizers.map((organizer) => (
            <label key={organizer.user_id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-sky-700" checked={data.grants.includes(organizer.user_id)}
                onChange={(event) => {
                  const checked = event.target.checked
                  setData((previous) => previous ? { ...previous, grants: checked
                    ? [...previous.grants, organizer.user_id] : previous.grants.filter((id) => id !== organizer.user_id) } : previous)
                }} />
              {organizer.name}
            </label>
          ))}
        </fieldset>
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <h3 className="font-semibold">Шаблони</h3>
          <p className="text-xs leading-relaxed text-slate-600">Для обох постів доступні {"{competition}, {tournament}, {home}, {away}, {kickoff}"}. Для результату також {"{score}, {goals}, {penalties}"}. Для жирного тексту використовуйте **слова**.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="telegram-result-template">Фінальний результат</Label>
              <Textarea id="telegram-result-template" maxLength={1500} rows={5} value={data.settings.result_template} onChange={(event) => setSetting("result_template", event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="telegram-stream-template">Анонс трансляції</Label>
              <Textarea id="telegram-stream-template" maxLength={1500} rows={5} value={data.settings.announcement_template} onChange={(event) => setSetting("announcement_template", event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="telegram-match-button">Кнопка сторінки матчу</Label>
              <Input id="telegram-match-button" maxLength={48} value={data.settings.match_button} onChange={(event) => setSetting("match_button", event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="telegram-stream-button">Кнопка YouTube</Label>
              <Input id="telegram-stream-button" maxLength={48} value={data.settings.stream_button} onChange={(event) => setSetting("stream_button", event.target.value)} />
            </div>
          </div>
          <p className="text-xs text-slate-600">Порожнє поле приховує відповідну кнопку.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || !target.trim()}>Зберегти налаштування</Button>
          <Button type="button" variant="outline" disabled={busy || !target.trim()} onClick={() => void submit("check")}>Перевірити підключення</Button>
        </div>
        {notice && <p className="text-sm" role="status">{notice}</p>}
      </form>
      <section className="space-y-2 border-t border-slate-200 pt-4">
        <h3 className="font-semibold">Останні публікації</h3>
        {data.history.length === 0 && <p className="text-sm text-slate-600">Історія публікацій порожня.</p>}
        {data.history.map((post) => (
          <div key={post.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
            <div>
              <p className="font-medium">{post.matches ? post.matches.home_team + " — " + post.matches.away_team : "Видалений матч"}</p>
              <p className="text-xs text-slate-600">
                {post.kind === "result" ? "Результат" : "Анонс"} · {telegramPostStatus(post)}
                {!post.message_id && !post.error && post.revision > post.delivered_revision && " · " + formatDateTimeForViewer(post.due_at, "uk-UA", "Europe/Kyiv")}
                {post.published_at && " · " + formatDateTimeForViewer(post.published_at, "uk-UA", "Europe/Kyiv")}
                {post.organizer_profiles?.name && " · " + post.organizer_profiles.name}
              </p>
            </div>
            {post.url && <a href={post.url} target="_blank" rel="noopener noreferrer" className="text-sky-800 underline">Відкрити</a>}
            {post.message_id && !post.deleted_at && (
              <Button type="button" size="sm" variant="outline" className="text-red-700" disabled={busy}
                onClick={() => setPostToDelete(post)}>Видалити з Telegram</Button>
            )}
            {post.blocked && !post.deleted_at && post.matches && data.settings.enabled && (
              retryPostId === post.id
                ? <div className="flex w-full flex-wrap items-center gap-2">
                  <p className="text-xs">{post.message_id ? "Повторити оновлення цього поста?" : "Підтвердьте, що перевірили канал і посту там немає."}</p>
                  <Button type="button" size="sm" disabled={busy} onClick={() => { void retryPost(post.id) }}>Підтвердити</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setRetryPostId(null)}>Скасувати</Button>
                </div>
                : <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setRetryPostId(post.id)}>Повторити</Button>
            )}
          </div>
        ))}
      </section>
      {postToDelete && channelId && (
        <MutationDialog
          title="Видалити допис із Telegram?"
          confirmLabel="Видалити з Telegram"
          onClose={() => setPostToDelete(null)}
          onConfirm={() => deletePost(postToDelete.id, channelId)}
        >
          {postToDelete.matches && <p className="font-semibold">{postToDelete.matches.home_team} — {postToDelete.matches.away_team}</p>}
          <p>Допис зникне з каналу «{data.settings.title}». У цій історії залишиться запис про видалення.</p>
        </MutationDialog>
      )}
    </div>
  )
}
