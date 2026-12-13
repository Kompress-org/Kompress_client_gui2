import { ChevronDown, ChevronUp, Pin, PinOff } from "lucide-react";
import { translate as tr } from "@/i18n";
import { PriceDecisionDetails } from "@/modules/pricing/components/PriceFieldTools";
import type { useRecordPricing } from "@/modules/pricing/hooks/useRecordPricing";
import { priceColumn } from "@/modules/pricing/lib/pricingState";
import { FieldDetailsPopover, type FieldInspectorCardProps } from "@/records/components/FieldInspectorCard";
import { FieldSummary } from "@/records/components/FieldSummary";
import {
  buildFieldDataMenu,
  buildPinnedDataMenuGroups,
  linkStatusLabel,
  type AccountingPeriodMenuInfo,
  type ConversionEvidenceInfo,
  type DataMenuRow,
  type DataMenuTone,
  type TargetTableFormatter,
} from "@/records/lib/dataMenu";
import { fieldTagInfo, type FieldSummaryInfo } from "@/records/lib/fieldInfo";
import type { PinnedLinkField } from "@/records/lib/recordDataMenuPreference";
import type { FieldView } from "@/records/lib/recordEditorHelpers";
import type { FormStateShape } from "@/records/lib/state";
import { Button } from "@/shared/ui/button";

const EMPTY_KEYS: ReadonlySet<string> = new Set<string>();

function toneClass(tone: DataMenuTone | undefined): string {
  switch (tone) {
    case "muted":
      return "text-muted-foreground";
    case "warning":
      return "text-warning-text";
    case "success":
      return "text-success-text";
    case "destructive":
      return "text-destructive-text";
    default:
      return "text-foreground";
  }
}

function DataMenuValue({
  row,
  onSelectFieldByKey,
}: {
  row: DataMenuRow;
  onSelectFieldByKey: (dataKey: string) => void;
}) {
  if (row.columnLinks && row.columnLinks.length > 0) {
    return (
      <span className="flex flex-wrap gap-x-2 gap-y-0.5">
        {row.columnLinks.map((col) => (
          <button
            key={col.dataKey}
            type="button"
            className="rounded-sm font-mono text-primary underline-offset-2 hover:underline focus-visible:underline"
            onClick={() => onSelectFieldByKey(col.dataKey)}
          >
            {col.name}
          </button>
        ))}
      </span>
    );
  }
  const valueClass = `${row.mono ? "font-mono " : ""}${toneClass(row.tone)} min-w-0 [overflow-wrap:anywhere]`;
  const jumpKey = row.jumpDataKey;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1">
      {jumpKey ? (
        <button
          type="button"
          className={`${valueClass} rounded-sm text-left underline decoration-dotted underline-offset-2 hover:text-primary focus-visible:text-primary`}
          onClick={() => onSelectFieldByKey(jumpKey)}
        >
          {row.value}
        </button>
      ) : (
        <span className={valueClass}>{row.value}</span>
      )}
      {row.suffix && <span className="text-warning-text">{row.suffix}</span>}
    </span>
  );
}

function PinButton({
  pinned,
  column,
  onClick,
}: {
  pinned: boolean;
  column: string;
  onClick: () => void;
}) {
  const label = pinned
    ? tr("data-menu-unpin-field", { column })
    : tr("data-menu-pin-field", { column });
  return (
    <button
      type="button"
      className="record-data-menu-pin"
      data-pinned={pinned}
      aria-pressed={pinned}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {pinned ? <PinOff className="size-3" aria-hidden /> : <Pin className="size-3" aria-hidden />}
    </button>
  );
}

export type RecordDataMenuProps = {
  form: FormStateShape;
  activeField: FieldView;
  activeSummary: FieldSummaryInfo | undefined;
  activeDiagnostic: string;
  expanded: boolean;
  onToggleExpanded: () => void;
  pinnedFields: readonly PinnedLinkField[];
  onTogglePin: (linkColumn: string, sourceColumn: string) => void;
  onUnpin: (linkColumn: string, sourceColumn: string) => void;
  formatter: TargetTableFormatter;
  pricing: ReturnType<typeof useRecordPricing>;
  inspectorProps: FieldInspectorCardProps;
  accountingPeriod?: AccountingPeriodMenuInfo | null;
  accountingDateColumn?: string;
  conversionEvidence?: ConversionEvidenceInfo | null;
  conversionEvidenceLoading?: boolean;
  onSelectFieldByKey: (dataKey: string) => void;
};

/**
 * Desktop bottom-right Data Menu inspired by `../client`'s TUI DataMenu:
 * shows pinned linked-record fields across the whole table plus live details
 * for the active column (type, semantic facts, formula & inputs, linked row,
 * conversion proof, ledger, rules, and carry).
 */
export function RecordDataMenu({
  form,
  activeField,
  activeSummary,
  activeDiagnostic,
  expanded,
  onToggleExpanded,
  pinnedFields,
  onTogglePin,
  onUnpin,
  formatter,
  pricing,
  inspectorProps,
  accountingPeriod,
  accountingDateColumn,
  conversionEvidence,
  conversionEvidenceLoading,
  onSelectFieldByKey,
}: RecordDataMenuProps) {
  const pinnedGroups = buildPinnedDataMenuGroups(form, pinnedFields, formatter, inspectorProps.linkDisplayByKey);
  const priceBindings = form.id
    ? pricing.bindings.filter((binding) => priceColumn(binding) === activeField.def.dataKey)
    : [];
  const diagnostic = activeDiagnostic && (
    <div className="record-field-diagnostic" data-level={activeField.diagnosticLevel} role="status">
      {activeDiagnostic}
    </div>
  );

  if (!expanded) {
    const collapsedPinned = pinnedGroups.flatMap((group) =>
      group.entries.map((entry) => ({
        key: `${group.linkColumn}:${entry.sourceColumn}`,
        link: group.linkLabel,
        label: entry.sourceColumn,
        value: entry.value || "—",
        changed: entry.changed,
      })),
    );
    return (
      <section className="record-field-hint record-data-menu" data-expanded="false" aria-label={tr("data-menu-title")}>
        {diagnostic}
        {collapsedPinned.length > 0 && (
          <div className="record-data-menu-pinned-strip">
            <Pin className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            <span className="flex min-w-0 items-center gap-2 truncate">
              {collapsedPinned.map((item) => (
                <span key={item.key} className="inline-flex shrink-0 items-baseline gap-1" title={`${item.link} → ${item.label}`}>
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className={`font-mono ${item.changed ? "text-warning-text" : "text-foreground"}`}>{item.value}</span>
                </span>
              ))}
            </span>
          </div>
        )}
        <span className="flex min-w-0 max-w-full items-center gap-1.5">
          {activeSummary && (
            <FieldSummary
              name={activeField.def.originalDisplayName}
              summary={activeSummary}
              script={activeField.def.columnInfo?.script?.script}
            />
          )}
          <FieldDetailsPopover {...inspectorProps} />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="h-7 w-7 shrink-0"
            aria-expanded={false}
            aria-label={tr("data-menu-expand")}
            title={tr("data-menu-expand")}
            onClick={onToggleExpanded}
          >
            <ChevronUp className="size-4" />
          </Button>
        </span>
        {priceBindings.map((binding) => (
          <PriceDecisionDetails key={binding.id} pricing={pricing} binding={binding} />
        ))}
      </section>
    );
  }

  const { rows, linkedRow } = buildFieldDataMenu({
    form,
    fieldIndex: activeField.index,
    valuesByKey: inspectorProps.valuesByKey ?? {},
    linkDisplayByKey: inspectorProps.linkDisplayByKey ?? {},
    modifiedKeys: inspectorProps.modifiedKeys ?? EMPTY_KEYS,
    facts: activeField.facts,
    override: inspectorProps.override,
    filterLocked: activeField.filterLocked,
    carry: form.carry,
    pinnedFields,
    formatter,
    accountingPeriod,
    accountingDateColumn,
    conversionEvidence,
    conversionEvidenceLoading,
  });
  const activeTag = fieldTagInfo(activeField.def, {
    overridden: !!inspectorProps.override?.expected,
    stale: !!inspectorProps.newerLink,
  });
  const onResetOverride = inspectorProps.onResetOverride;

  return (
    <section className="record-field-hint record-data-menu" data-expanded="true" aria-label={tr("data-menu-title")}>
      <div className="record-data-menu-header">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="min-w-0 truncate font-semibold text-foreground" title={activeField.def.originalDisplayName}>
            {activeField.def.originalDisplayName}
          </span>
          {activeTag && (
            <span className="record-field-tag" data-tone={activeTag.tone} title={activeTag.title}>
              {activeTag.label}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <FieldDetailsPopover {...inspectorProps} />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="h-6 w-6 shrink-0"
            aria-expanded={true}
            aria-label={tr("data-menu-collapse")}
            title={tr("data-menu-collapse")}
            onClick={onToggleExpanded}
          >
            <ChevronDown className="size-4" />
          </Button>
        </div>
      </div>

      <div className="record-data-menu-body">
        {diagnostic}

        {pinnedGroups.length > 0 && (
          <div className="record-data-menu-section" data-pinned="true">
            {pinnedGroups.map((group) => {
              const status = group.status && group.status !== "current" ? linkStatusLabel(group.status) : null;
              return (
                <div key={group.linkColumn}>
                  <div className="record-data-menu-group-title">
                    <button
                      type="button"
                      className="inline-flex min-w-0 items-center gap-1 rounded-sm hover:text-foreground focus-visible:text-foreground"
                      title={tr("data-menu-jump-to-link", { column: group.linkLabel })}
                      onClick={() => onSelectFieldByKey(group.linkColumn)}
                    >
                      <Pin className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{group.linkLabel}</span>
                      {group.linkDisplay && (
                        <span className="truncate font-mono text-foreground/80">· {group.linkDisplay}</span>
                      )}
                    </button>
                    {status && <span className={`shrink-0 ${toneClass(status.tone)}`}>{status.text}</span>}
                  </div>
                  <dl className="record-data-menu-grid">
                    {group.entries.map((entry) => (
                      <div key={`${group.linkColumn}:${entry.sourceColumn}`} className="record-data-menu-pin-row">
                        <dt className="truncate text-muted-foreground" title={entry.sourceColumn}>
                          {entry.sourceColumn}
                        </dt>
                        <dd
                          className={`min-w-0 truncate font-mono ${entry.changed ? "text-warning-text" : entry.loading ? "text-muted-foreground" : "text-foreground"}`}
                          title={entry.value || "—"}
                        >
                          {entry.value || "—"}
                        </dd>
                        <PinButton pinned column={entry.sourceColumn} onClick={() => onUnpin(entry.linkColumn, entry.sourceColumn)} />
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
        )}

        {rows.length > 0 && (
          <dl className="record-data-menu-grid record-data-menu-section">
            {rows.map((row) => (
              <div key={row.key} className="record-data-menu-row">
                <dt className="truncate text-muted-foreground" title={row.label}>{row.label}</dt>
                <dd className="min-w-0">
                  <DataMenuValue row={row} onSelectFieldByKey={onSelectFieldByKey} />
                </dd>
              </div>
            ))}
          </dl>
        )}

        {inspectorProps.override?.expected !== undefined && onResetOverride && (
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="xs" className="h-6 px-2 text-xs" onClick={onResetOverride}>
              {activeField.def.linkedValue?.overridable ? tr("record-copied-reset") : tr("record-script-reset")}
            </Button>
          </div>
        )}

        {linkedRow && (
          <div className="record-data-menu-section">
            <div className="record-data-menu-group-title">
              <span className="truncate">
                {linkedRow.targetTable}
                {linkedRow.recordId ? <span className="ml-1 font-mono">#{linkedRow.recordId}</span> : null}
              </span>
              <span className="shrink-0 opacity-75">{tr("data-menu-pin-hint")}</span>
            </div>
            <dl className="record-data-menu-grid">
              {linkedRow.rows.map((col) => (
                <div key={col.column} className="record-data-menu-pin-row">
                  <dt className="truncate text-muted-foreground" title={col.column}>
                    {col.column}
                  </dt>
                  <dd
                    className={`min-w-0 truncate font-mono ${col.changed ? "text-warning-text" : "text-foreground"}`}
                    title={col.value || "—"}
                  >
                    {col.value || "—"}
                  </dd>
                  <PinButton
                    pinned={col.pinned}
                    column={col.column}
                    onClick={() => onTogglePin(linkedRow.linkColumn, col.column)}
                  />
                </div>
              ))}
            </dl>
          </div>
        )}

        {priceBindings.map((binding) => (
          <div key={binding.id} className="record-data-menu-section">
            <PriceDecisionDetails pricing={pricing} binding={binding} />
          </div>
        ))}
      </div>
    </section>
  );
}
