import { useDialogContent } from "@/shared/utils/use-dialog-content";
import type { KeyboardEventHandler, ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { cn } from "@/shared/utils/utils";

type MessageDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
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
  onKeyDown,
  description,
  children,
  footer,
  showCloseButton = true,
  busy = false,
  className,
  titleClassName,
  descriptionClassName,
}: MessageDialogProps) {
  const content = useDialogContent(open, { title, description, children, footer, showCloseButton, className, titleClassName, descriptionClassName });
  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && busy) return;
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className={content.className} showCloseButton={content.showCloseButton} onKeyDown={onKeyDown}>
        <DialogHeader>
          <DialogTitle className={content.titleClassName}>{content.title}</DialogTitle>
          {content.description && (
            <DialogDescription className={content.descriptionClassName}>{content.description}</DialogDescription>
          )}
        </DialogHeader>
        {content.children}
        {(content.footer || content.showCloseButton) && (
          <DialogFooter showCloseButton={content.showCloseButton}>{content.footer}</DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
