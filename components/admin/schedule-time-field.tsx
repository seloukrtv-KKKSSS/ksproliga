"use client"

import { useId } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ScheduleTimeField({ id, label, value, onChange }: {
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
          type="time"
          step={60}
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
          Час уточнюється
        </Button>
      </div>
    </div>
  )
}
