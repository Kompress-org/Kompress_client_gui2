import { middleEllipsisParts } from "@/shared/utils/middleEllipsis"
import { cn } from "@/shared/utils/utils"

/**
 * One line of text that gives way in the middle: the head is cut with `…` and the tail stays
 * readable. When the whole text fits, it reads exactly as written.
 *
 * Used by the phone record form; the desktop record form is meant to adopt it too.
 */
function MiddleEllipsis({ text, className }: { text: string; className?: string }) {
  const [head, tail] = middleEllipsisParts(text)
  return (
    <span data-slot="middle-ellipsis" className={cn("flex min-w-0 whitespace-pre", className)}>
      <span className="min-w-0 truncate">{head}</span>
      <span className="shrink-0">{tail}</span>
    </span>
  )
}

export { MiddleEllipsis }
