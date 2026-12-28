import { CircleAlert, Info, Loader2, TriangleAlert } from "lucide-react";
import { useDialogContent } from "@/shared/utils/use-dialog-content";
import { cn } from "@/shared/utils/utils";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { InteractionDialogRequest, InteractionDialogTone } from "@/shared/utils/confirmService";

const toneStyle: Record<InteractionDialogTone, { Icon: typeof Info; className: string }> = {
  info: { Icon: Info, className: "text-muted-foreground" },
  warning: { Icon: TriangleAlert, className: "text-warning-text" },
  danger: { Icon: CircleAlert, className: "text-destructive-text" },
};

type InteractionDialogProps = {
  request: InteractionDialogRequest | null;
  onChoose: (buttonId: string | null) => void;
};

/** A dialog with any number of buttons. Pressing one chooses its id; closing it chooses nothing. */
export function InteractionDialog({ request, onChoose }: InteractionDialogProps) {
  const open = request !== null;
  const content = useDialogContent(open, request);
  const tone = content?.tone ? toneStyle[content.tone] : null;
  const ToneIcon = tone?.Icon ?? null;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && content?.busy) return;
    if (!nextOpen) onChoose(null);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className={cn(content?.tone === "danger" && "border-destructive-text", content?.tone === "warning" && "border-warning-text")}>
        <DialogHeader>
          <DialogTitle className={cn(ToneIcon && "flex items-center gap-2")}>
            {ToneIcon && tone && <ToneIcon className={cn("size-5 shrink-0", tone.className)} aria-hidden />}
            <span className="min-w-0 break-words">{content?.title}</span>
          </DialogTitle>
          {(content?.description || content?.body) && (
            <DialogDescription asChild>
              <div className="grid gap-2 wrap-anywhere">
                {content.description}
                {content.body && <p className="max-h-[50vh] overflow-y-auto whitespace-pre-line break-words text-sm text-foreground">{content.body}</p>}
              </div>
            </DialogDescription>
          )}
        </DialogHeader>
        {content?.children}
        <DialogFooter className="flex-wrap gap-2">
          {content?.buttons.map((button) => (
            <Button
              key={button.id}
              type="button"
              className="relative h-auto min-h-(--control-height) max-w-full whitespace-normal"
              variant={button.variant ?? "default"}
              aria-busy={button.busy}
              disabled={Boolean(content?.busy || button.disabled)}
              onClick={() => onChoose(button.id)}
            >
              {button.busy && <span className="absolute start-0.5" aria-hidden><Loader2 className="size-3 animate-spin" /></span>}
              {button.label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
