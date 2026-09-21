import { useDialogContent } from "@/hooks/use-dialog-content";
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  destructive?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = tr("common-cancel"),
  destructive = false,
  busy = false,
  disabled = false,
  onConfirm,
}: ConfirmDialogProps) {
  const content = useDialogContent(open, { title, description, children, confirmLabel, cancelLabel, destructive, busy, disabled });
  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && busy) return;
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{content.title}</DialogTitle>
          {content.description && <DialogDescription>{content.description}</DialogDescription>}
        </DialogHeader>
        {content.children}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={content.busy} onClick={() => onOpenChange(false)}>
            {content.cancelLabel}
          </Button>
          <Button
            type="button"
            variant={content.destructive ? "destructive" : "default"}
            disabled={content.busy || content.disabled}
            onClick={onConfirm}
          >
            {content.busy && <Loader2 className="animate-spin" />}
            {content.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
