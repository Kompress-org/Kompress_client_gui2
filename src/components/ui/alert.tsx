import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { translate as tr } from "@/i18n"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const alertVariants = cva(
  "relative grid min-w-0 w-full max-w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive:
          "border-destructive/40 bg-destructive-surface text-destructive-surface-foreground *:data-[slot=alert-description]:text-destructive-surface-foreground/90 [&>svg]:text-current",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Alert({
  className,
  variant,
  children,
  inline = false,
  ...props
}: React.ComponentProps<"div">& VariantProps<typeof alertVariants> & { inline?: boolean }) {
  const errorText = alertContentText(children)
  const [open, setOpen] = React.useState(variant === "destructive" && !inline)

  React.useEffect(() => {
    if (variant === "destructive" && !inline && errorText) setOpen(true)
  }, [errorText, inline, variant])

  if (variant === "destructive" && !inline) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-destructive">{tr("msg-error")}</DialogTitle>
            <DialogDescription className="sr-only">{tr("error-dialog-description")}</DialogDescription>
          </DialogHeader>
          <div
            data-slot="alert"
            role="alert"
            className={cn(alertVariants({ variant }), "max-h-[min(60vh,32rem)] overflow-y-auto [&>[data-slot=alert-title]]:hidden", className)}
            {...props}
          >
            {children}
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setOpen(false)}>{tr("common-dismiss")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      {children}
    </div>
  )
}

function alertContentText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(alertContentText).join(" ")
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return alertContentText(node.props.children)
  return ""
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "col-start-2 grid min-w-0 max-w-full justify-items-start gap-1 [overflow-wrap:anywhere] text-sm text-muted-foreground [&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription }
