import { CircleAlert, Info, TriangleAlert } from "lucide-react";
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
  const tone = toneStyle[content?.tone ?? "info"];
  const ToneIcon = tone.Icon;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onChoose(null); }}>
      <DialogContent className={cn(content?.tone === "danger" && "border-destructive-text", content?.tone === "warning" && "border-warning-text")}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ToneIcon className={cn("size-5 shrink-0", tone.className)} aria-hidden />
            <span className="min-w-0 break-words">{content?.title}</span>
          </DialogTitle>
          {content?.description && <DialogDescription>{content.description}</DialogDescription>}
        </DialogHeader>
        {content?.body && (
          <p className="max-h-[50vh] overflow-y-auto whitespace-pre-line break-words text-sm">{content.body}</p>
        )}
        <DialogFooter className="flex-wrap gap-2">
          {content?.buttons.map((button) => (
            <Button
              key={button.id}
              type="button"
              variant={button.variant ?? "default"}
              onClick={() => onChoose(button.id)}
            >
              {button.label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
