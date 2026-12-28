import { useId, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
};

export const fullscreenDialogClassName = "flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] sm:max-w-none data-[state=open]:animate-none data-[state=closed]:animate-none max-md:h-[var(--visual-viewport-height,100dvh)] max-md:max-h-[var(--visual-viewport-height,100dvh)]";

export function FullscreenView({ open, onOpenChange, title, description, actions, children, returnFocusRef }: Props) {
  const { t } = useTranslation();
  const descriptionId = useId();
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent showCloseButton={false}
      className={fullscreenDialogClassName}
      aria-describedby={description ? descriptionId : undefined}
      onCloseAutoFocus={(event) => { event.preventDefault(); returnFocusRef.current?.focus(); }}>
      <header className="flex max-h-[35dvh] shrink-0 flex-wrap items-start gap-3 overflow-auto border-b px-4 py-3 max-sm:gap-2 max-sm:px-3 max-sm:py-2">
        <div className="min-w-[min(100%,12rem)] flex-1 space-y-1 break-words">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          {description && <DialogDescription id={descriptionId}>{description}</DialogDescription>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {actions}
          <DialogClose asChild><Button size="icon" variant="ghost" aria-label={t("import-progress-done-close")} title={t("import-progress-done-close")}><X /></Button></DialogClose>
        </div>
      </header>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto p-4 max-sm:p-3">{children}</div>
    </DialogContent>
  </Dialog>;
}
