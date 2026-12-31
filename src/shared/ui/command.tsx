"use client"

import * as React from "react"
import { Command as CommandPrimitive, useCommandState } from "cmdk"
import { SearchIcon } from "lucide-react"

import { listKey, type KeymapMode } from "@/shared/keybindings/keybindings"
import { commandOption, createOptionReveal, revealHighlighted, type OptionReveal } from "@/shared/ui/option_reveal/optionReveal"
import { useOptionFollow } from "@/shared/ui/option_reveal/useOptionReveal"
import { cn } from "@/shared/utils/utils"
import { translate as tr } from "@/i18n"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog"

/**
 * Reads the highlighted item from cmdk itself, which knows it for controlled and uncontrolled lists alike. Goes after
 * the items, so they have their values by then, and inside cmdk, so the list has scrolled a whole row before cmdk makes
 * sure the item is in view and finds nothing left to scroll.
 */
function CommandHighlight({ list, rootRef }: { list: OptionReveal; rootRef: React.RefObject<HTMLDivElement | null> }) {
  const value = useCommandState((state) => state.value)
  useOptionFollow(list, value, (option) => commandOption(rootRef.current, option))
  return null
}

const itemUnder = ({ target }: React.PointerEvent) => target instanceof Element ? target.closest("[cmdk-item]") : null

function Command({
  className,
  ref,
  children,
  onPointerMoveCapture,
  onPointerDownCapture,
  onWheelCapture,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  const rootRef = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => rootRef.current!, [])
  const [list] = React.useState(createOptionReveal)
  return (
    <CommandPrimitive
      ref={rootRef}
      onPointerMoveCapture={(event) => {
        onPointerMoveCapture?.(event)
        // cmdk would highlight whichever item came to a resting pointer.
        if (!list.point(itemUnder(event), event)) event.stopPropagation()
      }}
      onPointerDownCapture={(event) => {
        onPointerDownCapture?.(event)
        // cmdk highlights the pressed item, also when the pointer rested on it.
        list.release()
        list.point(itemUnder(event), event)
      }}
      onWheelCapture={(event) => {
        onWheelCapture?.(event)
        list.release()
      }}
      data-slot="command"
      vimBindings={false}
      className={cn(
        "flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground",
        className
      )}
      {...props}
    >
      {children}
      <CommandHighlight list={list} rootRef={rootRef} />
    </CommandPrimitive>
  )
}

function CommandDialog({
  title = tr("command-palette-title"),
  description = tr("command-palette-description"),
  children,
  className,
  showCloseButton = true,
  commandProps,
  ...props
}: React.ComponentProps<typeof Dialog> & {
  title?: string
  description?: string
  className?: string
  showCloseButton?: boolean
  commandProps?: React.ComponentProps<typeof Command>
}) {
  return (
    <Dialog
      {...props}
      onOpenChange={(open) => {
        // Let go of the input as soon as the palette closes, so the very next key reaches the page instead of the fading dialog.
        if (!open && document.activeElement instanceof HTMLElement) document.activeElement.blur()
        props.onOpenChange?.(open)
      }}
    >
      <DialogHeader className="sr-only">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <DialogContent
        className={cn("overflow-hidden p-0 sm:h-[22rem] max-sm:top-[calc(var(--visual-viewport-top,0px)+1rem)] max-sm:translate-y-0", className)}
        showCloseButton={showCloseButton}
      >
        <Command {...commandProps} className="max-sm:max-h-[calc(var(--visual-viewport-height,100dvh)-2rem)] **:data-[slot=command-input-wrapper]:h-12 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]]:px-2 [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
          {children}
        </Command>
      </DialogContent>
    </Dialog>
  )
}

function CommandInput({
  className,
  onKeyDown,
  listMode = "palette",
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input> & { listMode?: KeymapMode }) {
  return (
    <div
      data-slot="command-input-wrapper"
      className="flex h-9 shrink-0 items-center gap-2 border-b px-3"
    >
      <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          "flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:text-[max(1rem,16px)]",
          className
        )}
        {...props}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.defaultPrevented || event.nativeEvent.isComposing) return
          const key = listKey(event, listMode)
          if (!key) {
            // Mapped keys come here as arrows too.
            if (event.key === "ArrowDown" || event.key === "ArrowUp") revealHighlighted(event.currentTarget)
            return
          }
          event.preventDefault()
          event.currentTarget.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
        }}
      />
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto",
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className="py-6 text-center text-sm"
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden p-1 text-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("-mx-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function CommandItem({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-text data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-current [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:py-2.5",
        className
      )}
      {...props}
    />
  )
}

function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "ml-auto text-xs tracking-widest text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
}
