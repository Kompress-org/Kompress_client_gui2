import { useMemo } from "react";
import { translate as tr } from "@/i18n";
import type { SearchField } from "@/records/api";
import { PickDialogFrame, usePickLayout } from "@/records/components/PickDialogFrame";
import { RecordSearch, type SearchPick } from "@/records/components/RecordSearch";
import { useWorkspace } from "@/workspace/store";

const ignore = () => {};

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
  const layout = usePickLayout(isPhone);
  const field = fieldName || targetTable;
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
        onVisit: onVisit && ((id) => {
          onOpenChange(false);
          onVisit(id);
        }),
        onCancel: () => onOpenChange(false),
        touch: layout.touch,
      }}
    />
  ) : null;

  return (
    <PickDialogFrame open={open} onOpenChange={onOpenChange} layout={layout}
      title={tr("record-pick-title", { field })} description={tr("gui-related-record-picker-type-to-search-supports-column-da")}>
      {search}
    </PickDialogFrame>
  );
}
