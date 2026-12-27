import * as React from "react"

import { cn } from "@/shared/utils/utils"

type WrappingInputProps = Omit<React.ComponentProps<"textarea">, "rows" | "onChange" | "value"> & {
  value: string
  onValueChange: (value: string, selectionStart: number) => void
  multiline?: boolean
}

/**
 * The invisible copy gives the editor the height of the displayed text, even when its
 * column changes width. A zero-width space gives an empty last line its height.
 * Only multiline fields take Enter for a line break. Other fields leave it to navigation.
 */
function WrappingInput({ ref, className, value, onValueChange, multiline = false, ...props }: WrappingInputProps) {
  const editor = React.useRef<HTMLTextAreaElement>(null)
  React.useImperativeHandle(ref, () => editor.current!, [])
  React.useEffect(() => {
    const element = editor.current
    if (!element || multiline) return
    const keepOneLine = (event: InputEvent) => {
      if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") event.preventDefault()
    }
    element.addEventListener("beforeinput", keepOneLine)
    return () => element.removeEventListener("beforeinput", keepOneLine)
  }, [multiline])
  return (
    <div data-slot="wrapping-input-frame" className={cn("relative w-full min-w-0", className)}>
      <div aria-hidden="true" className="invisible whitespace-pre-wrap [overflow-wrap:anywhere]">{value}{"\u200b"}</div>
      <textarea
        {...props}
        ref={editor}
        data-slot={multiline ? "textarea" : "wrapping-input"}
        enterKeyHint={multiline ? "enter" : props.enterKeyHint}
        rows={1}
        value={value}
        onChange={(event) => {
          const next = event.target.value
          // Keep line breaks already present in stored text when editing a single-line field.
          onValueChange(multiline || /[\r\n]/.test(value) ? next : next.replace(/\r\n?|\n/g, " "), event.target.selectionStart)
        }}
        className="absolute inset-0 block size-full min-h-0 resize-none overflow-hidden border-0 bg-transparent p-0 whitespace-pre-wrap shadow-none outline-none [overflow-wrap:anywhere] [text-align:inherit] placeholder:text-muted-foreground"
      />
    </div>
  )
}

export { WrappingInput }
