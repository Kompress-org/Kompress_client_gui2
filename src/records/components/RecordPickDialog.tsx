import { translate as tr } from "@/i18n";
import { RecordSearch } from "@/records/components/RecordSearch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/shared/ui/sheet";
import { useIsMobile } from "@/shared/utils/use-mobile";

const ignore = () => {};

/** Choosing a row for a link: the Space P data search with its scope locked to the link's table and Enter choosing the row. */
export function RecordPickDialog({
  open,
  onOpenChange,
  profile,
  fieldName,
  targetTable,
  initialQuery,
  onChoose,
  isPhone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: string;
  fieldName: string;
  targetTable: string;
  initialQuery?: string;
  onChoose: (id: string, displayValues: string[]) => void;
  /** Phones get the search as a bottom sheet; without it the viewport width decides. */
  isPhone?: boolean;
}) {
  const compactViewport = useIsMobile();
  const phone = isPhone ?? compactViewport;
  const field = fieldName || targetTable;
  const title = tr("record-pick-title", { field });
  const description = tr("gui-related-record-picker-type-to-search-supports-column-da");
  // Mounted only while open, so every opening starts from the typed text with a fresh list.
  const search = open && profile && targetTable ? (
    <RecordSearch
      profile={profile}
      catalogProfile={profile}
      initialTable={targetTable}
      requestedMode="data"
      open={open}
      onRecordOpened={ignore}
      narrowTable=""
      onNarrow={ignore}
      activeFilter={null}
      pick={{
        table: targetTable,
        field,
        initialQuery,
        onChoose: (id, displayValues) => {
          onChoose(id, displayValues);
          onOpenChange(false);
        },
        onCancel: () => onOpenChange(false),
      }}
    />
  ) : null;

  if (phone) return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="flex h-[min(42rem,90dvh)] flex-col gap-2 px-4 pt-10">
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{description}</SheetDescription>
        {search}
      </SheetContent>
    </Sheet>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="pt-12 sm:max-w-5xl">
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {search}
      </DialogContent>
    </Dialog>
  );
}
