import * as React from "react"

import { formatTemporal, getDateOrder, parseTemporal, subscribeDateOrder } from "@/lib/temporal"
import type { TemporalInputKind } from "@/lib/temporalInput"

import { temporalInputPattern, temporalInputPlaceholder, withTemporalInputValue } from "@/lib/temporalInput"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  const order = React.useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder)
  const temporalKind: TemporalInputKind | null = type === "date"
    ? "date"
    : type === "datetime-local" ? "datetime-local" : null
  const [draft, setDraft] = React.useState<string | null>(null)
  const [focused, setFocused] = React.useState(false)
  // A value set from outside while typing (e.g. `dnes` read as today) replaces the draft.
  React.useEffect(() => {
    if (!focused || (draft !== null && parseTemporal(draft, order) !== String(props.value ?? ""))) setDraft(null)
  }, [props.value, order, focused])
  const display = formatTemporal(String(props.value ?? props.defaultValue ?? ""), order)
  const temporalProps: React.ComponentProps<"input"> = temporalKind ? {
    type: "text",
    value: focused && draft !== null ? draft : display,
    defaultValue: undefined,
    placeholder: temporalInputPlaceholder(temporalKind, order),
    pattern: temporalInputPattern(temporalKind, order),
    onFocus: (event) => { setFocused(true); props.onFocus?.(event) },
    onBlur: (event) => { setFocused(false); setDraft(null); props.onBlur?.(event) },
    onChange: (event) => {
      setDraft(event.target.value)
      withTemporalInputValue(event.target, temporalKind, order, () => props.onChange?.(event), props.min, props.max)
    },
  } : {}
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
      {...temporalProps}
    />
  )
}

export { Input }
