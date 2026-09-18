import * as React from "react"

import { formatTemporal, parseTemporal, isCanonicalDate, getDateOrder, subscribeDateOrder } from "@/lib/temporal"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  const order = React.useSyncExternalStore(subscribeDateOrder, getDateOrder)
  const temporal = type === "date" || type === "datetime-local"
  const [draft, setDraft] = React.useState<string | null>(null)
  const [focused, setFocused] = React.useState(false)
  React.useEffect(() => { if (!focused) setDraft(null) }, [props.value, order, focused])
  const display = formatTemporal(String(props.value ?? props.defaultValue ?? ""), order)
  const pattern = order === "day-month-year" ? "DD-MM-YYYY" : "YYYY-MM-DD"
  const temporalProps: React.ComponentProps<"input"> = temporal ? {
    type: "text",
    value: focused && draft !== null ? draft : display,
    defaultValue: undefined,
    placeholder: type === "date" ? pattern : `${pattern}THH:mm:ss`,
    pattern: order === "day-month-year" ? (type === "date" ? "[0-9]{2}-[0-9]{2}-[0-9]{4}" : "[0-9]{2}-[0-9]{2}-[0-9]{4}[T ].+") : (type === "date" ? "[0-9]{4}-[0-9]{2}-[0-9]{2}" : "[0-9]{4}-[0-9]{2}-[0-9]{2}[T ].+"),
    onFocus: (event) => { setFocused(true); props.onFocus?.(event) },
    onBlur: (event) => { setFocused(false); setDraft(null); props.onBlur?.(event) },
    onChange: (event) => {
      const text = event.target.value
      const start = event.target.selectionStart
      const end = event.target.selectionEnd
      setDraft(text)
      const canonical = parseTemporal(text, order)
      const valid = !text || (isCanonicalDate(canonical.slice(0, 10))
        && (type === "date" ? canonical.length === 10 : Number.isFinite(Date.parse(canonical)))
        && (!props.min || canonical >= String(props.min)) && (!props.max || canonical <= String(props.max)))
      event.target.setCustomValidity(valid ? "" : (type === "date" ? pattern : `${pattern}THH:mm:ss`))
      event.target.value = canonical
      props.onChange?.(event)
      event.target.value = text
      event.target.setSelectionRange(start, end)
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
