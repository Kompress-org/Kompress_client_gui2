import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type MessageDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  showCloseButton?: boolean;
  busy?: boolean;
  className?: string;
  titleClassName?: string;
  descriptionClassName?: string;
};

export function MessageDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  showCloseButton = true,
  busy = false,
  className,
  titleClassName,
  descriptionClassName,
}: MessageDialogProps) {
  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && busy) return;
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className={className}>
        <DialogHeader>
          <DialogTitle className={titleClassName}>{title}</DialogTitle>
          {description && (
            <DialogDescription className={descriptionClassName}>{description}</DialogDescription>
          )}
        </DialogHeader>
        {children}
        {(footer || showCloseButton) && (
          <DialogFooter showCloseButton={showCloseButton}>{footer}</DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
