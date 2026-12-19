import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Copy, Info, Pin, PinOff } from "lucide-react";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { formatTemporal } from "@/shared/temporal/temporal";
import {
  carryRuleSummary, classifyFieldOrigin, coupledLinkedColumns, downstreamScriptTargets, fieldDetails, fieldTagInfo,
  linkedFieldSource, scriptInputEntries, validationRuleLines,
  type FieldDetails, type LedgerSourceEntry, type LedgerTargetEntry, type SourceFormula,
} from "@/records/lib/fieldInfo";
import { canPinField, type DataMenuLayout } from "@/records/lib/dataMenu";
import type { DataMenuField } from "@/records/lib/recordViewPreference";
import type { AccountingPeriodSummary, ConversionEvidenceInfo, LinkedRowSnapshot, LinkedRowStatus } from "@/records/lib/linkedRowInfo";
import type { EffectiveCarryRules } from "@/tables/lib/carryMappings";
import type { ResolvedLink } from "@/records/lib/linkVersions";
import type { FieldDefinition } from "@/records/lib/state";
import { LinkMode } from "@/tables/lib/linkMode";

export type NewerLinkInfo = { version: string; values: Array<{ column: string; saved: string; latest: string }> };

export type FieldInspectorCardProps = {
  field: FieldDefinition;
  fields: FieldDefinition[];
  valuesByKey?: Record<string, string>;
  linkDisplayByKey?: Record<string, string>;
  modifiedKeys?: ReadonlySet<string>;
  override?: { expected?: string; actual?: string } | null;
  resolvedLink?: ResolvedLink | null;
  linkedRow?: LinkedRowSnapshot | null;
  dataMenu?: DataMenuLayout;
  newerLink?: NewerLinkInfo | null;
  conversionEvidence?: ConversionEvidenceInfo | null;
  conversionEvidenceLoading?: boolean;
  onOpenRateSource?: () => void;
  accountingPeriod?: AccountingPeriodSummary | null;
  filterLocked?: boolean;
  carry?: EffectiveCarryRules | null;
  facts?: Array<[string, string]>;
  onJumpToField?: (dataKey: string) => void;
  onResetOverride?: () => void;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** A column name that moves the cursor to that column when the card can. */
function ColumnRef({ name, dataKey, onJump }: { name: string; dataKey: string; onJump?: (dataKey: string) => void }) {
  if (!onJump) return <span className="font-mono">{name}</span>;
  return (
    <button type="button" className="font-mono text-primary underline-offset-2 hover:underline focus-visible:underline" onClick={() => onJump(dataKey)}>
      {name}
    </button>
  );
}

function ColumnRefs({ columns, onJump }: { columns: Array<{ name: string; dataKey: string }>; onJump?: (dataKey: string) => void }) {
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-0.5">
      {columns.map((column) => <ColumnRef key={column.dataKey} name={column.name} dataKey={column.dataKey} onJump={onJump} />)}
    </div>
  );
}

function editabilityText(details: FieldDetails, locked: boolean): string {
  if (locked) return tr("field-inspector-locked");
  switch (details.editability) {
    case "editable":
      return tr("field-inspector-editable");
    case "auto-editable":
      return tr("field-inspector-auto-editable");
    case "locked":
      return tr("field-inspector-locked");
    case "read-only":
      return tr("field-inspector-read-only");
  }
}

function scriptBehaviour(script: NonNullable<FieldDetails["script"]>): string {
  if (!script.clientEvaluable) return tr("field-inspector-script-server");
  return script.overridable ? tr("field-inspector-script-overridable") : tr("field-inspector-script-strict");
}

function copyScript(script: string) {
  navigator.clipboard.writeText(script).then(
    () => toast.success(tr("field-inspector-script-copied")),
    () => toast.error(tr("field-inspector-script-copy-failed")),
  );
}

/** A formula box with a Readable / Raw Steel toggle and a Copy button. */
function FormulaCodeBox({ script, readableFormula, resetKey }: { script: string; readableFormula?: string; resetKey: string }) {
  const readable = readableFormula && readableFormula !== script ? readableFormula : undefined;
  const [showRaw, setShowRaw] = useState(false);
  useEffect(() => setShowRaw(false), [resetKey]);
  const shown = readable && !showRaw ? readable : script;
  return (
    <div className="relative">
      <pre className={`max-h-48 overflow-auto rounded border bg-muted px-2.5 py-2 font-mono text-sm leading-normal whitespace-pre ${readable ? "pr-32 [@media(pointer:coarse)]:pr-40" : "pr-10 [@media(pointer:coarse)]:pr-14"}`}><code>{shown}</code></pre>
      <div className="absolute right-1 top-1 flex items-center gap-0.5">
        {readable && (
          <Button type="button" variant="ghost" size="xs" className="h-7 px-2 text-sm [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3" aria-pressed={showRaw} onClick={() => setShowRaw(!showRaw)}>
            {showRaw ? tr("field-inspector-show-readable") : tr("field-inspector-show-raw")}
          </Button>
        )}
        <Button type="button" variant="ghost" size="icon-sm" className="h-7 w-7 [@media(pointer:coarse)]:size-11" aria-label={tr("field-inspector-copy-script")} title={tr("field-inspector-copy-script")}
          onClick={() => copyScript(shown)}>
          <Copy className="size-4" />
        </Button>
      </div>
    </div>
  );
}

/** A labeled formula block showing which table and column the formula runs on. */
function SourceFormulaBlock({ source, resetKey }: { source: SourceFormula; resetKey: string }) {
  const target = `${source.table}.${source.column}`;
  return (
    <div className="space-y-1">
      <div className="text-muted-foreground">{tr("field-inspector-calculated-on", { target })}</div>
      {source.description && <p className="text-muted-foreground">{source.description}</p>}
      <FormulaCodeBox script={source.script} readableFormula={source.readableFormula} resetKey={`${resetKey}:${target}`} />
    </div>
  );
}

/** Expandable viewer for a formula living on a linked table. */
function SourceFormulaDisclosure({ source, resetKey, showColumnName = false }: { source: SourceFormula; resetKey: string; showColumnName?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [resetKey]);
  const column = `${source.table}.${source.column}`;
  const label = showColumnName
    ? (open ? tr("field-inspector-hide-source-formula-for", { column }) : tr("field-inspector-show-source-formula-for", { column }))
    : (open ? tr("field-inspector-hide-source-formula") : tr("field-inspector-show-source-formula"));
  return (
    <div className="space-y-1.5">
      <Button type="button" variant="outline" size="xs" className="h-7 gap-1 px-2 text-sm [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        {label}
      </Button>
      {open && <SourceFormulaBlock source={source} resetKey={resetKey} />}
    </div>
  );
}

function LedgerOpSign({ operation, direction }: { operation: LedgerSourceEntry["operation"]; direction: "in" | "out" }) {
  if (operation === "add") return <span className="inline-block w-4 shrink-0 text-center font-mono font-semibold text-success-text" aria-label={tr("field-inspector-ledger-adds")}>+</span>;
  if (operation === "sub") return <span className="inline-block w-4 shrink-0 text-center font-mono font-semibold text-destructive-text" aria-label={tr("field-inspector-ledger-subtracts")}>−</span>;
  return <span className="inline-block w-4 shrink-0 text-center font-mono text-muted-foreground">{direction === "in" ? "←" : "→"}</span>;
}

/** Incoming postings feeding a ledger column, with inline expandable formulas. */
function LedgerSourcesList({ sources, resetKey }: { sources: LedgerSourceEntry[]; resetKey: string }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  useEffect(() => setExpanded(null), [resetKey]);
  return (
    <ul className="space-y-1.5">
      {sources.map((source, index) => {
        const isOpen = expanded === index;
        return (
          <li key={`${source.operation}:${source.table}:${source.column}:${source.linkColumn}:${index}`} className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <LedgerOpSign operation={source.operation} direction="in" />
              <span className="font-mono">{source.table}.{source.column}</span>
              <span className="text-muted-foreground">
                {tr("field-inspector-via", { link: source.linkColumn })}
                {source.dateColumn ? ` · ${source.dateColumn}` : ""}
              </span>
              {source.sourceScript && (
                <Button type="button" variant="ghost" size="xs" className="h-auto shrink-0 gap-1 px-1.5 py-0.5 text-sm text-primary"
                  aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : index)}>
                  {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                  {isOpen ? tr("field-inspector-hide-source-formula") : tr("field-inspector-show-source-formula")}
                </Button>
              )}
            </div>
            {isOpen && source.sourceScript && (
              <div className="pl-5">
                <SourceFormulaBlock source={source.sourceScript} resetKey={`${resetKey}:ledger:${index}`} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Outgoing ledger postings updated when this column is saved. */
function LedgerTargetsList({ targets }: { targets: LedgerTargetEntry[] }) {
  return (
    <ul className="space-y-1">
      {targets.map((target, index) => (
        <li key={`${target.operation}:${target.targetTable}:${target.targetColumn}:${target.linkColumn}:${index}`} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <LedgerOpSign operation={target.operation} direction="out" />
          <span className="font-mono">{target.targetTable}.{target.targetColumn}</span>
          {target.linkColumn && (
            <span className="text-muted-foreground">
              {tr("field-inspector-via", { link: target.linkColumn })}
              {target.dateColumn ? ` · ${target.dateColumn}` : ""}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function linkedStatusText(status: LinkedRowStatus): { text: string; className: string } | null {
  switch (status) {
    case "deleted": return { text: tr("data-menu-status-deleted"), className: "text-destructive-text" };
    case "restricted": return { text: tr("data-menu-status-restricted"), className: "text-warning-text" };
    case "unavailable": return { text: tr("data-menu-status-unavailable"), className: "text-muted-foreground" };
    default: return null;
  }
}

function PinField({ menu, field }: { menu: DataMenuLayout; field: DataMenuField }) {
  const pinned = menu.isPinned(field);
  const label = tr(pinned ? "data-menu-unpin-field" : "data-menu-pin-field", { column: field.column });
  return (
    <button
      type="button"
      className={`inline-flex size-6 shrink-0 items-center justify-center rounded hover:bg-muted ${pinned ? "text-primary" : "text-muted-foreground"}`}
      aria-pressed={pinned}
      aria-label={label}
      title={label}
      onClick={() => menu.toggle(field)}
    >
      {pinned ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}
    </button>
  );
}

/** Everything the record page knows about one column: where its value comes from, what it feeds, and its rules. */
export function FieldInspectorCard({
  field, fields, valuesByKey, linkDisplayByKey, modifiedKeys, override, resolvedLink, linkedRow,
  dataMenu, newerLink, conversionEvidence, conversionEvidenceLoading, onOpenRateSource, accountingPeriod,
  filterLocked, carry, facts, onJumpToField, onResetOverride,
}: FieldInspectorCardProps) {
  const kind = classifyFieldOrigin(field);
  const details = fieldDetails(field);
  const tag = fieldTagInfo(field, { stale: !!newerLink });
  const locked = !!filterLocked || details.editability === "locked";
  const showEditabilityBadge = locked || (kind !== "script-overridable" && kind !== "readonly");
  const nameOf = (dataKey: string) => fields.find((candidate) => candidate.dataKey === dataKey)?.originalDisplayName ?? dataKey;
  const hasField = (dataKey: string) => fields.some((candidate) => candidate.dataKey === dataKey);
  const jump = onJumpToField && ((dataKey: string) => { if (hasField(dataKey)) onJumpToField(dataKey); });
  const typeText = details.link ? "" : field.fieldType || field.dataType;
  const typeSubtitle = typeText
    ? (details.fixedCurrency ? `${typeText} · ${details.fixedCurrency}` : typeText)
    : (details.fixedCurrency ?? "");

  const script = details.script;
  const [expandedInput, setExpandedInput] = useState<number | null>(null);
  useEffect(() => setExpandedInput(null), [field.dataKey]);
  const inputs = script
    ? scriptInputEntries(field, { valuesByKey, linkDisplayByKey, modifiedKeys }).filter((entry) => !entry.isEffect)
    : [];
  const live = valuesByKey !== undefined;
  const overridden = override?.expected !== undefined;
  const usedBy = downstreamScriptTargets(field).map((dataKey) => ({ dataKey, name: nameOf(dataKey) }));
  const ledgerSources = details.ledgerSources ?? [];
  const ledgerTargets = details.ledgerTargets ?? [];
  const coupled = details.link ? coupledLinkedColumns(field, fields) : [];
  const linked = kind === "linked-value" ? linkedFieldSource(field) : null;
  const savedVersion = resolvedLink?.saved?.version;
  const rules = validationRuleLines(field);
  const carryText = carryRuleSummary(field, carry);
  const shownFacts = facts ?? [];

  const origin: ReactNode[] = [];
  if (script) {
    origin.push(
      <div key="script" className="space-y-1.5">
        {script.description && <p>{script.description}</p>}
        <FormulaCodeBox script={script.script} readableFormula={script.readableFormula} resetKey={field.dataKey} />
        {(script.overridable || !script.clientEvaluable) && (
          <p className="text-muted-foreground">{scriptBehaviour(script)}</p>
        )}
        {inputs.length > 0 && (
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className={`${live ? "w-3/5" : ""} pb-0.5 font-medium`}>{tr("field-inspector-inputs")}</th>
                {live && <th className="pb-0.5 font-medium">{tr("field-inspector-input-value")}</th>}
              </tr>
            </thead>
            <tbody>
              {inputs.map((input, index) => {
                const isExpanded = expandedInput === index;
                const hasExpandableSource = !!input.sourceScript || (input.sourceLedger?.length ?? 0) > 0;
                const showSourceLabel = !!input.source && !input.label.includes(input.source) && !input.sourceLedger?.length;
                return (
                  <Fragment key={`${input.label}:${index}`}>
                    <tr className="border-t align-top">
                      <td className="py-0.5 pr-2">
                        <div className="truncate font-mono" title={input.label}>
                          {input.columnKey && jump && hasField(input.columnKey)
                            ? <ColumnRef name={nameOf(input.columnKey)} dataKey={input.columnKey} onJump={jump} />
                            : input.label}
                        </div>
                        {(showSourceLabel || hasExpandableSource) && (
                          <div className="flex flex-wrap items-center gap-x-1.5 text-muted-foreground">
                            {showSourceLabel && <span className="truncate">{input.source}</span>}
                            {input.sourceLedger && input.sourceLedger.length > 0 && (
                              <span className="truncate font-mono">
                                {input.sourceLedger.slice(0, 2).map((source) =>
                                  `${source.operation === "add" ? "+ " : source.operation === "sub" ? "− " : ""}${source.table}.${source.column}`,
                                ).join(", ")}
                                {input.sourceLedger.length > 2 ? ", …" : ""}
                              </span>
                            )}
                            {input.sourceScript && (
                              <Button type="button" variant="ghost" size="xs" className="h-auto shrink-0 gap-1 px-1.5 py-0.5 text-sm text-primary"
                                aria-expanded={isExpanded} onClick={() => setExpandedInput(isExpanded ? null : index)}>
                                {isExpanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                                {isExpanded ? tr("field-inspector-hide-source-formula") : tr("field-inspector-show-source-formula")}
                              </Button>
                            )}
                            {!input.sourceScript && input.sourceLedger && (input.sourceLedger.length > 1 || input.sourceLedger.some((s) => !!s.sourceScript)) && (
                              <Button type="button" variant="ghost" size="xs" className="h-auto shrink-0 gap-1 px-1.5 py-0.5 text-sm text-primary"
                                aria-expanded={isExpanded} onClick={() => setExpandedInput(isExpanded ? null : index)}>
                                {isExpanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                                {isExpanded ? tr("field-inspector-hide-ledger-sources") : tr("field-inspector-show-ledger-sources")}
                              </Button>
                            )}
                          </div>
                        )}
                      </td>
                      {live && (
                        <td className={`truncate py-0.5 ${input.modified ? "text-warning-text" : ""}`} title={input.value}>
                          {input.value === undefined
                            ? <span className="text-muted-foreground">{input.columnKey ? "—" : tr("field-inspector-input-related")}</span>
                            : input.value || "—"}
                          {input.modified && <span className="ml-1">{tr("field-inspector-input-modified")}</span>}
                        </td>
                      )}
                    </tr>
                    {isExpanded && input.sourceScript && (
                      <tr>
                        <td colSpan={live ? 2 : 1} className="pb-1.5 pt-0.5">
                          <SourceFormulaBlock source={input.sourceScript} resetKey={`${field.dataKey}:input:${index}`} />
                        </td>
                      </tr>
                    )}
                    {isExpanded && !input.sourceScript && input.sourceLedger && input.sourceLedger.length > 0 && (
                      <tr>
                        <td colSpan={live ? 2 : 1} className="pb-1.5 pt-0.5">
                          <LedgerSourcesList sources={input.sourceLedger} resetKey={`${field.dataKey}:input-ledger:${index}`} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
        {overridden && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-warning/40 px-2 py-1">
            <span>{tr("field-inspector-calculated")} <span className="font-mono">{override!.expected}</span></span>
            <span className="text-warning-text">{tr("field-inspector-current")} <span className="font-mono">{override!.actual ?? valuesByKey?.[field.dataKey] ?? ""}</span></span>
            {onResetOverride && (
              <Button type="button" size="sm" variant="outline" className="ml-auto h-7 px-2 text-sm [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3" onClick={onResetOverride}>{tr("record-script-reset")}</Button>
            )}
          </div>
        )}
      </div>,
    );
  }
  if (details.link) {
    const { table, mode } = details.link;
    origin.push(
      <div key="link" className="space-y-1.5">
        <p>{mode === LinkMode.Copied ? tr("field-inspector-copied-explain", { table }) : tr("field-inspector-lookup-explain", { table })}</p>
        {mode === LinkMode.Copied && savedVersion !== undefined && savedVersion !== null && String(savedVersion) !== "" && (
          <p className="text-muted-foreground">{tr("field-inspector-saved-version", { version: String(savedVersion) })}</p>
        )}
        {details.linkDisplayScript && <SourceFormulaDisclosure source={details.linkDisplayScript} resetKey={field.dataKey} showColumnName />}
        {coupled.length > 0 && (
          <div>
            <div className="text-muted-foreground">{tr("field-inspector-also-fills")}</div>
            <ColumnRefs columns={coupled} onJump={jump} />
          </div>
        )}
      </div>,
    );
  }
  if (linked) {
    origin.push(
      <div key="linked" className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{linked.linkColumn} → {linked.source}</span>
          {jump && hasField(linked.linkColumn) && (
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-sm [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3" onClick={() => jump(linked.linkColumn)}>{tr("field-inspector-go-to-link")}</Button>
          )}
        </div>
        <p>{linked.mode === LinkMode.Copied ? tr("field-inspector-from-copied-explain")
          : linked.mode === LinkMode.Lookup ? tr("field-inspector-from-lookup-explain")
          : tr("field-inspector-from-explain")}</p>
        {linked.sourceScript && <SourceFormulaBlock source={linked.sourceScript} resetKey={field.dataKey} />}
        {overridden && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-warning/40 px-2 py-1">
            <span>{tr("field-inspector-copied")} <span className="font-mono">{override!.expected}</span></span>
            <span className="text-warning-text">{tr("field-inspector-current")} <span className="font-mono">{override!.actual ?? valuesByKey?.[field.dataKey] ?? ""}</span></span>
            {onResetOverride && (
              <Button type="button" size="sm" variant="outline" className="ml-auto h-7 px-2 text-sm [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3" onClick={onResetOverride}>{tr("record-copied-reset")}</Button>
            )}
          </div>
        )}
      </div>,
    );
  }
  if (newerLink) {
    origin.push(
      <div key="newer" className="space-y-1">
        <p className="text-warning-text">{tr("field-inspector-newer-version", { version: newerLink.version })}</p>
        {newerLink.values.length > 0 && (
          // Phones list the saved and latest values under each other; three narrow columns would cut them off.
          <dl className="space-y-1.5 md:hidden">
            {newerLink.values.map((value) => (
              <div key={value.column} className="min-w-0 border-t pt-1">
                <dt className="font-mono [overflow-wrap:anywhere]">{value.column}</dt>
                <dd className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
                  <span className="text-muted-foreground">{tr("field-inspector-newer-saved")}</span>
                  <span className="[overflow-wrap:anywhere]">{value.saved || "—"}</span>
                  <span className="text-muted-foreground">{tr("field-inspector-newer-latest")}</span>
                  <span className={`[overflow-wrap:anywhere] ${value.saved !== value.latest ? "text-warning-text" : ""}`}>{value.latest || "—"}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {newerLink.values.length > 0 && (
          <table className="w-full table-fixed border-collapse max-md:hidden">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="pb-0.5 font-medium">{tr("field-inspector-newer-column")}</th>
                <th className="pb-0.5 font-medium">{tr("field-inspector-newer-saved")}</th>
                <th className="pb-0.5 font-medium">{tr("field-inspector-newer-latest")}</th>
              </tr>
            </thead>
            <tbody>
              {newerLink.values.map((value) => (
                <tr key={value.column} className="border-t">
                  <td className="truncate py-0.5 pr-2 font-mono" title={value.column}>{value.column}</td>
                  <td className="truncate py-0.5 pr-2" title={value.saved}>{value.saved || "—"}</td>
                  <td className={`truncate py-0.5 ${value.saved !== value.latest ? "text-warning-text" : ""}`} title={value.latest}>{value.latest || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>,
    );
  }
  if (kind === "fx") {
    origin.push(
      <div key="fx" className="space-y-1">
        <p>{tr("field-inspector-fx-explain")}</p>
        {details.conversionInputs.length > 0 && (
          <div>
            <div className="text-muted-foreground">{tr("field-inspector-conversion-inputs")}</div>
            <ColumnRefs columns={details.conversionInputs.map((dataKey) => ({ dataKey, name: nameOf(dataKey) }))} onJump={jump} />
          </div>
        )}
      </div>,
    );
  }
  if (kind === "ledger") {
    origin.push(
      <div key="ledger" className="space-y-1.5">
        {ledgerSources.length > 0 ? (
          <LedgerSourcesList sources={ledgerSources} resetKey={field.dataKey} />
        ) : (
          <p>{tr("field-inspector-ledger-explain")}</p>
        )}
        {details.booleanLedger === "ANY" && <p className="text-muted-foreground">{tr("field-inspector-boolean-ledger-any")}</p>}
        {details.booleanLedger === "ALL" && <p className="text-muted-foreground">{tr("field-inspector-boolean-ledger-all")}</p>}
      </div>,
    );
  }
  if (kind === "child-reference" && details.childReferencePath) {
    origin.push(<p key="children">{tr("field-inspector-children-explain", { path: details.childReferencePath })}</p>);
  }
  if (kind === "readonly") origin.push(<p key="readonly">{tr("field-inspector-readonly-explain")}</p>);

  const linkedStatus = linkedRow ? linkedStatusText(linkedRow.status) : null;
  const proofRows: Array<[string, string]> = conversionEvidence ? [
    ...(conversionEvidence.originalAmount ? [[tr("data-menu-fx-original"), `${conversionEvidence.originalAmount}${conversionEvidence.originalCurrency ? ` ${conversionEvidence.originalCurrency}` : ""}`] as [string, string]] : []),
    ...(conversionEvidence.convertedAmount ? [[tr("data-menu-fx-converted"), `${conversionEvidence.convertedAmount}${conversionEvidence.convertedCurrency ? ` ${conversionEvidence.convertedCurrency}` : ""}`] as [string, string]] : []),
    ...(conversionEvidence.foreignUnits && conversionEvidence.accountingUnits ? [[tr("data-menu-fx-rate"), `${conversionEvidence.foreignUnits}${conversionEvidence.foreignCurrency ? ` ${conversionEvidence.foreignCurrency}` : ""} = ${conversionEvidence.accountingUnits}${conversionEvidence.convertedCurrency ? ` ${conversionEvidence.convertedCurrency}` : ""}`] as [string, string]] : []),
    ...(conversionEvidence.basisDate ? [[tr("data-menu-fx-basis-date"), formatTemporal(conversionEvidence.basisDate)] as [string, string]] : []),
    ...(conversionEvidence.rateDate ? [[tr("data-menu-fx-rate-date"), formatTemporal(conversionEvidence.rateDate)] as [string, string]] : []),
    ...(conversionEvidence.sourceId ? [[tr("data-menu-fx-source"), conversionEvidence.sourceId] as [string, string]] : []),
    ...(conversionEvidence.observationId ? [[tr("conversion-official"), `#${conversionEvidence.observationId}`] as [string, string]] : []),
    ...(conversionEvidence.customId ? [[tr("conversion-saved-custom"), `#${conversionEvidence.customId}`] as [string, string]] : []),
    ...(conversionEvidence.customVersion ? [[tr("gui-saved-version"), conversionEvidence.customVersion] as [string, string]] : []),
    ...(conversionEvidence.customNote ? [[tr("single-entry-note"), conversionEvidence.customNote] as [string, string]] : []),
    ...(conversionEvidence.selectedBy ? [[tr("fx-selected-by"), conversionEvidence.selectedBy] as [string, string]] : []),
    ...(conversionEvidence.selectionReason ? [[tr("conversion-reason"), conversionEvidence.selectionReason] as [string, string]] : []),
    [tr("data-menu-fx-proof"), `#${conversionEvidence.evidenceId}`],
  ] : [];
  const lockedText = filterLocked ? tr("field-inspector-filter-locked") : details.editability === "locked" ? tr("field-inspector-validation-locked") : "";
  const hasRules = rules.length > 0 || !!carryText || shownFacts.length > 0 || !!lockedText || !!accountingPeriod;

  return (
    <div className="space-y-3 text-sm">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="min-w-0 truncate text-base font-semibold" title={field.originalDisplayName}>{field.originalDisplayName}</span>
          {dataMenu && canPinField(field) && <PinField menu={dataMenu} field={{ column: field.dataKey }} />}
          {tag && <span className="record-field-tag" data-tone={tag.tone} title={tag.title}>{tag.label}</span>}
          {showEditabilityBadge && <span className="record-field-tag">{editabilityText(details, locked)}</span>}
          {details.unique && <span className="record-field-tag">{tr("field-inspector-unique")}</span>}
          {details.rounded && <span className="record-field-tag">{tr("field-inspector-rounded")}</span>}
        </div>
        {typeSubtitle && (
          <div className="font-mono text-muted-foreground">{typeSubtitle}</div>
        )}
      </header>
      {origin.length > 0 && <Section title={tr("field-inspector-how-it-works")}>{origin}</Section>}
      {linkedRow && (linkedStatus || linkedRow.columns.length > 0) && (
        <Section title={`${linkedRow.targetTable}${linkedRow.recordId ? ` #${linkedRow.recordId}` : ""}`}>
          {linkedStatus && <p className={linkedStatus.className}>{linkedStatus.text}</p>}
          {linkedRow.columns.length > 0 && (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5">
              {linkedRow.columns.map((col) => (
                <div key={col.column} className="contents">
                  <dt className="truncate text-muted-foreground" title={col.column}>{col.column}</dt>
                  <dd className={`min-w-0 truncate font-mono ${col.changed ? "text-warning-text" : ""}`} title={col.value || "—"}>
                    {col.value || "—"}
                  </dd>
                  {dataMenu
                    ? <PinField menu={dataMenu} field={{ linkColumn: field.dataKey, column: col.column }} />
                    : <span />}
                </div>
              ))}
            </dl>
          )}
        </Section>
      )}
      {(proofRows.length > 0 || conversionEvidenceLoading) && (
        <Section title={tr("data-menu-fx-proof")}>
          {proofRows.length > 0 ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              {proofRows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 truncate font-mono" title={value}>{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-muted-foreground">{tr("common-loading")}</p>
          )}
          {onOpenRateSource && <Button type="button" className="h-auto p-0 text-xs" variant="link" onClick={onOpenRateSource}>
            {tr("fx-open-rate-source")}
          </Button>}
        </Section>
      )}
      {ledgerTargets.length > 0 && (
        <Section title={tr("field-inspector-updates-ledgers")}>
          <LedgerTargetsList targets={ledgerTargets} />
        </Section>
      )}
      {usedBy.length > 0 && (
        <Section title={tr("field-inspector-used-by")}>
          <ColumnRefs columns={usedBy} onJump={jump} />
        </Section>
      )}
      {hasRules && (
        <Section title={tr("field-inspector-rules")}>
          <ul className="space-y-0.5">
            {lockedText && <li>{lockedText}</li>}
            {rules.map((rule) => <li key={rule}>{rule}</li>)}
            {carryText && <li>{tr("field-inspector-new-row", { rule: carryText })}</li>}
          </ul>
          {(accountingPeriod || shownFacts.length > 0) && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              {accountingPeriod && (
                <div className="contents">
                  <dt className="text-muted-foreground">{tr("data-menu-accounting-period")}</dt>
                  <dd className={`min-w-0 truncate ${accountingPeriod.status === "closed" ? "text-warning-text" : ""}`}>
                    {`${formatTemporal(accountingPeriod.start)} – ${formatTemporal(accountingPeriod.end)} · ${accountingPeriod.status === "open" ? tr("data-menu-period-open") : tr("data-menu-period-closed")}`}
                  </dd>
                </div>
              )}
              {shownFacts.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 truncate" title={value}>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </Section>
      )}
    </div>
  );
}

/** A compact Details button that opens the active column's inspector card. */
export function FieldDetailsPopover({ inStatusBar, ...props }: FieldInspectorCardProps & { inStatusBar?: boolean }) {
  const [open, setOpen] = useState(false);
  // Moving to a column hands focus to the form, so closing must not return it to the button.
  const keepFocusRef = useRef(false);
  const { onJumpToField } = props;
  const jump = onJumpToField && ((dataKey: string) => {
    keepFocusRef.current = true;
    setOpen(false);
    onJumpToField(dataKey);
  });
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) keepFocusRef.current = false; }}>
      <PopoverTrigger asChild>
        <Button type="button" variant={inStatusBar ? "secondary" : "ghost"} size="xs" className="h-7 shrink-0 px-2 text-sm max-md:h-9" title={tr("field-inspector-details-title", { column: props.field.originalDisplayName })}>
          <Info className="size-4" />
          {tr(inStatusBar ? "record-field-info" : "field-inspector-details")}
          {inStatusBar && <ChevronDown className="size-3.5 rotate-180" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align={inStatusBar ? "start" : "end"} side="top" className="max-h-[min(36rem,75vh)] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto p-3.5 max-md:max-h-[min(36rem,70dvh)] max-md:p-3"
        aria-label={tr("field-inspector-details-title", { column: props.field.originalDisplayName })}
        onCloseAutoFocus={(event) => { if (keepFocusRef.current) event.preventDefault(); }}>
        <FieldInspectorCard {...props} onJumpToField={jump} />
      </PopoverContent>
    </Popover>
  );
}
