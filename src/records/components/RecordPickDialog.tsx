import { useMemo, type KeyboardEvent } from "react";
import { translate as tr } from "@/i18n";
import type { SearchField } from "@/records/api";
import { RecordSearch, type SearchPick } from "@/records/components/RecordSearch";
import { useWorkspace } from "@/workspace/store";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/shared/ui/sheet";
import { actionIn, listAction } from "@/shared/keybindings/keybindings";
import { useIsMobile } from "@/shared/utils/use-mobile";

const ignore = () => {};
const coarsePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

/** Choosing a row for a link: the Space P data search with its scope locked to the link's table and Enter choosing the row. */
export function RecordPickDialog({
  open,
  onOpenChange,
  profile,
  fieldName,
  targetTable,
  scope,
  initialQuery,
  onChoose,
  onVisit,
  isPhone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: string;
  fieldName: string;
  targetTable: string;
  /** Conditions every offered row meets; the panel shows them above the list. */
  scope?: SearchField[];
  initialQuery?: string;
  onChoose: (id: string, displayValues: string[]) => void;
  onVisit?: SearchPick["onVisit"];
  /** Phones get the search as a bottom sheet; without it the viewport width decides. */
  isPhone?: boolean;
}) {
  const workspace = useWorkspace((state) => state.selectedProfile);
  const compactViewport = useIsMobile();
  const phone = isPhone ?? compactViewport;
  // A touch keyboard would cover half the list, so touch screens open on the list and focus search on tap.
  const touch = phone || coarsePointer();
  const field = fieldName || targetTable;
  const title = tr("record-pick-title", { field });
  const description = tr("gui-related-record-picker-type-to-search-supports-column-da");
  // Callers work the scope out on every render; the search starts again only when it changes.
  const scopeKey = JSON.stringify(scope ?? []);
  const scopeFilter = useMemo(() => {
    const fields: SearchField[] = JSON.parse(scopeKey);
    return fields.length > 0 ? { query: "", fields } : null;
  }, [scopeKey]);
  // Mounted only while open, so every opening starts from the typed text with a fresh list.
  const search = open && profile && targetTable ? (
    <RecordSearch
      profile={profile}
      catalogProfile={workspace}
      initialTable={targetTable}
      requestedMode="data"
      open={open}
      onRecordOpened={ignore}
      narrowTable={targetTable}
      onNarrow={ignore}
      activeFilter={scopeFilter}
      pick={{
        table: targetTable,
        field,
        initialQuery,
        onChoose: (id, displayValues) => {
          onChoose(id, displayValues);
          onOpenChange(false);
        },
        onVisit: onVisit && ((id, version) => {
          onOpenChange(false);
          onVisit(id, version);
        }),
        onCancel: () => onOpenChange(false),
        touch,
      }}
    />
  ) : null;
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
        {search}
      </SheetContent>
    </Sheet>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[calc(min(60dvh,560px)+13rem)] content-start pt-12 [scrollbar-gutter:stable] sm:max-w-5xl" onOpenAutoFocus={openOnList} onKeyDown={closeOnCancelKey}>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {search}
      </DialogContent>
    </Dialog>
  );
}
