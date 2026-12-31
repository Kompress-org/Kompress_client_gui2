import type { KeyboardEvent, ReactNode } from "react";
import { actionIn, listAction } from "@/shared/keybindings/keybindings";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/shared/ui/sheet";
import { useIsMobile } from "@/shared/utils/use-mobile";

const coarsePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

/** Phones get a bottom sheet; without `isPhone` the viewport width decides. */
export function usePickLayout(isPhone?: boolean) {
  const compactViewport = useIsMobile();
  const phone = isPhone ?? compactViewport;
  // A touch keyboard would cover half the list, so touch screens open on the list and focus search on tap.
  return { phone, touch: phone || coarsePointer() };
}

/** The large panel a link's row or company is chosen in. */
export function PickDialogFrame({ open, onOpenChange, layout: { phone, touch }, title, description, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layout: ReturnType<typeof usePickLayout>;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const openOnList = (event: Event) => {
    if (!touch) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement | null)?.focus();
  };
  // The panel may sit over a filter entry or a form whose own cancel key would otherwise end that entry too.
  const closeOnCancelKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (listAction(event, "picker") !== "exit" && actionIn(event.nativeEvent, "general") !== "exit"
      && actionIn(event.nativeEvent, "form_search") !== "cancel_form_search") return;
    event.preventDefault();
    onOpenChange(false);
  };

  if (phone) return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="flex h-[min(42rem,90dvh)] flex-col gap-2 px-4 pt-10" onOpenAutoFocus={openOnList} onKeyDown={closeOnCancelKey}>
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{description}</SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[calc(min(60dvh,560px)+13rem)] content-start pt-12 [scrollbar-gutter:stable] sm:max-w-5xl" onOpenAutoFocus={openOnList} onKeyDown={closeOnCancelKey}>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}
