"use client"

import { useId } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { UNCONFIRMED_MATCH_DATE, UNCONFIRMED_MATCH_TIME } from "@/lib/match-utils"

export function ScheduleField({ type, id, label, value, onChange }: {
  type: "date" | "time"
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const generatedId = useId()
  const inputId = id ?? generatedId

  return (
    <div className="min-w-0">
      <Label htmlFor={inputId} className="text-xs font-semibold text-slate-700">{label}</Label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Input
          id={inputId}
          type={type}
          step={type === "time" ? 60 : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 min-w-0 flex-auto basis-28"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={!value}
          onClick={() => onChange("")}
          className="shrink-0 text-xs aria-pressed:border-blue-300 aria-pressed:bg-blue-50 aria-pressed:text-blue-900"
        >
          {type === "date" ? UNCONFIRMED_MATCH_DATE : UNCONFIRMED_MATCH_TIME}
        </Button>
      </div>
    </div>
  )
}
