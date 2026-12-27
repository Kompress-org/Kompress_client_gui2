import type { CSSProperties, RefObject } from "react";
import { flushSync } from "react-dom";
import { RecordLinkInput } from "@/records/components/RecordLinkInput";
import { isCompanyTable } from "@/records/lib/companies";
import { linkSelectedValue } from "@/records/lib/linkSuggestions";
import type { FilterSlot } from "@/records/lib/recordEditorHelpers";
import type { FieldDefinition } from "@/records/lib/state";
import { WrappingInput } from "@/shared/ui/wrapping-input";

export type RecordFilterFieldsProps = {
  profile: string;
  fields: readonly FieldDefinition[];
  filterEntry: FilterSlot[];
  filterActive: number;
  filterEditing: boolean;
  isPhone: boolean;
  touch: boolean;
  busy: boolean;
  activeLabelRef: RefObject<HTMLDivElement | null>;
  onSetFilterActive: (index: number) => void;
  onSetFilterEditing: (editing: boolean) => void;
  onUpdateSlot: (slot: FilterSlot, value: string, display?: string) => void;
};

export function RecordFilterFields({
  profile,
  fields,
  filterEntry,
  filterActive,
  filterEditing,
  isPhone,
  touch,
  busy,
  activeLabelRef,
  onSetFilterActive,
  onSetFilterEditing,
  onUpdateSlot,
}: RecordFilterFieldsProps) {
  return (
    <div
      className="record-fields"
      data-wide={filterEntry.length > 24 || undefined}
      style={{ "--record-rows": Math.ceil(filterEntry.length / 2) } as CSSProperties}
    >
      {filterEntry.map((slot, index) => {
        const field = fields[slot.fieldIndex];
        return (
          <div
            key={slot.id}
            data-active={index === filterActive || undefined}
            data-editable="true"
            className="record-field-row group"
            onClick={() => {
              if (filterEditing && index === filterActive) return;
              // Touch screens have no key to start typing, so a tap opens the slot's input right away.
              if ((isPhone || touch) && !busy) flushSync(() => { onSetFilterActive(index); onSetFilterEditing(true); });
              else onSetFilterActive(index);
            }}
          >
            <div ref={index === filterActive ? activeLabelRef : undefined} className="record-field-label">
              <span className="record-field-name min-w-0 truncate" title={field.originalDisplayName}>{field.originalDisplayName}</span>
            </div>
            <div className="record-field-value">
              {filterEditing && index === filterActive && !field.childReference && field.isLink && field.linkTargetTable && !isCompanyTable(field.linkTargetTable) ? (
                <div className="flex min-w-0 items-center gap-1.5" data-record-field-editor>
                  <RecordLinkInput
                    wrapText
                    profile={profile}
                    targetTable={field.linkTargetTable}
                    displayColumns={field.linkDisplayColumns ?? []}
                    selected={slot.field.kind === "column" && !!slot.field.value}
                    selectedDisplay={slot.display ?? slot.field.value}
                    onClearSelection={() => onUpdateSlot(slot, "")}
                    onQueryChange={(text) => onUpdateSlot(slot, text)}
                    onSelect={(id, displayValues) => onUpdateSlot(slot, id, linkSelectedValue(displayValues) || id)}
                    placeholder={field.originalDisplayName}
                    autoFocus
                    isPhone={isPhone}
                  />
                </div>
              ) : filterEditing && index === filterActive ? (
                <div data-record-field-editor>
                  <WrappingInput
                    autoFocus
                    disabled={busy}
                    value={slot.field.value}
                    placeholder={field.originalDisplayName}
                    className="text-sm"
                    enterKeyHint="search"
                    autoComplete="off"
                    onValueChange={(text) => onUpdateSlot(slot, text)}
                  />
                </div>
              ) : (
                <div className="record-field-text min-w-0 flex-1 truncate text-sm">
                  {slot.display ?? (slot.field.value || (isPhone ? <span className="text-muted-foreground">{field.originalDisplayName}</span> : "\u00a0"))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
