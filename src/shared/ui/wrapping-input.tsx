import * as React from "react"

import { cn } from "@/shared/utils/utils"

type WrappingInputProps = Omit<React.ComponentProps<"textarea">, "rows" | "onChange" | "value"> & {
  value: string
  onValueChange: (value: string) => void
}

/**
 * A single-line text editor whose value wraps onto further lines instead of scrolling sideways,
 * so a long value (an IBAN, a company name) stays readable in full while it is typed.
 * Enter never adds a line break: it is left to the surrounding key handling, such as moving to
 * the next field, and pasted line breaks become spaces.
 *
 * Used by the phone record form; the desktop record form is meant to adopt it too.
 */
function WrappingInput({ className, value, onValueChange, ...props }: WrappingInputProps) {
  const ref = React.useRef<HTMLTextAreaElement>(null)
  React.useEffect(() => {
    const element = ref.current
    if (!element) return
    const keepOneLine = (event: InputEvent) => {
      if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") event.preventDefault()
    }
    element.addEventListener("beforeinput", keepOneLine)
    return () => element.removeEventListener("beforeinput", keepOneLine)
  }, [])
  return (
    <textarea
      ref={ref}
      data-slot="wrapping-input"
      rows={1}
      value={value}
      onChange={(event) => onValueChange(event.target.value.replace(/\r\n?|\n/g, " "))}
      className={cn(
        "field-sizing-content block min-h-0 w-full resize-none border-0 bg-transparent p-0 shadow-none outline-none [overflow-wrap:anywhere] placeholder:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export { WrappingInput }
