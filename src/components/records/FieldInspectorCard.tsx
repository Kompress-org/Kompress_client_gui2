import { useRef, useState, type ReactNode } from "react";
import { Copy, Info } from "lucide-react";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  carryRuleSummary, classifyFieldOrigin, coupledLinkedColumns, downstreamScriptTargets, fieldTagInfo,
  linkedFieldSource, scriptInputEntries, validationRuleLines,
} from "@/lib/forms/fieldInfo";
import type { EffectiveCarryRules } from "@/lib/forms/carryMappings";
import type { ResolvedLink } from "@/lib/forms/linkVersions";
import { isOverridableScript, type FormTableScript } from "@/lib/forms/scripts";
import type { FieldDefinition } from "@/lib/forms/state";
import type { FieldValidation } from "@/lib/forms/validation";
import { LinkMode } from "@/lib/linkMode";

export type NewerLinkInfo = { version: string; values: Array<{ column: string; saved: string; latest: string }> };

export type FieldInspectorCardProps = {
  field: FieldDefinition;
  fields: FieldDefinition[];
  tableName: string;
  scripts: FormTableScript[];
  valuesByKey?: Record<string, string>;
  linkDisplayByKey?: Record<string, string>;
  modifiedKeys?: ReadonlySet<string>;
  override?: { expected?: string; actual?: string } | null;
  resolvedLink?: ResolvedLink | null;
  newerLink?: NewerLinkInfo | null;
  validation?: FieldValidation | null;
  filterLocked?: boolean;
  carry?: EffectiveCarryRules | null;
  facts?: Array<[string, string]>;
  onJumpToField?: (dataKey: string) => void;
  onResetOverride?: () => void;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-[0.6875rem] font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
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

function editabilityText(field: FieldDefinition, locked: boolean): string {
  if (locked) return tr("field-inspector-locked");
  switch (classifyFieldOrigin(field)) {
    case "plain":
    case "link-lookup":
    case "link-copied":
      return tr("field-inspector-editable");
    case "script-overridable":
      return tr("field-inspector-auto-editable");
    default:
      return tr("field-inspector-read-only");
  }
}

function scriptBehaviour(script: FormTableScript): string {
  if (!script.clientEvaluable) return tr("field-inspector-script-server");
  return isOverridableScript(script) ? tr("field-inspector-script-overridable") : tr("field-inspector-script-strict");
}

function copyScript(script: string) {
  navigator.clipboard.writeText(script).then(
    () => toast.success(tr("field-inspector-script-copied")),
    () => toast.error(tr("field-inspector-script-copy-failed")),
  );
}

/** Everything the record page knows about one column: where its value comes from, what it feeds, and its rules. */
export function FieldInspectorCard({
  field, fields, tableName, scripts, valuesByKey, linkDisplayByKey, modifiedKeys, override, resolvedLink, newerLink,
  validation, filterLocked, carry, facts, onJumpToField, onResetOverride,
}: FieldInspectorCardProps) {
  const kind = classifyFieldOrigin(field);
  const tag = fieldTagInfo(field, { stale: !!newerLink });
  const locked = !!filterLocked || !!validation?.locked;
  const nameOf = (dataKey: string) => fields.find((candidate) => candidate.dataKey === dataKey)?.originalDisplayName ?? dataKey;
  const hasField = (dataKey: string) => fields.some((candidate) => candidate.dataKey === dataKey);
  const jump = onJumpToField && ((dataKey: string) => { if (hasField(dataKey)) onJumpToField(dataKey); });
  const typeText = field.fieldType || field.dataType;
  const storageType = field.fieldType && field.fieldType !== field.dataType ? field.dataType : "";

  const script = field.script;
  const inputs = script ? scriptInputEntries(field, { valuesByKey, linkDisplayByKey, modifiedKeys }) : [];
  const live = valuesByKey !== undefined;
  const overridden = override?.expected !== undefined;
  const usedBy = downstreamScriptTargets(field.dataKey, tableName, scripts).map((dataKey) => ({ dataKey, name: nameOf(dataKey) }));
  const coupled = field.isLink
    ? coupledLinkedColumns(field.dataKey, fields).map((name) => ({
      name,
      dataKey: fields.find((candidate) => candidate.linkedValue?.linkColumn === field.dataKey && candidate.originalDisplayName === name)?.dataKey ?? name,
    }))
    : [];
  const linked = kind === "linked-value" ? linkedFieldSource(field) : null;
  const savedVersion = resolvedLink?.saved?.version;
  const rules = validationRuleLines(validation);
  const carryText = carryRuleSummary(field.dataKey, carry);
  const shownFacts = facts ?? [];

  const origin: ReactNode[] = [];
  if (script) {
    origin.push(
      <div key="script" className="space-y-1.5">
        {script.description && <p>{script.description}</p>}
        <div className="relative">
          <pre className="max-h-40 overflow-auto rounded border bg-muted px-2 py-1.5 pr-8 font-mono text-[0.6875rem] leading-4 whitespace-pre"><code>{script.script}</code></pre>
          <Button type="button" variant="ghost" size="icon-sm" className="absolute right-1 top-1 h-6 w-6" aria-label={tr("field-inspector-copy-script")} title={tr("field-inspector-copy-script")}
            onClick={() => copyScript(script.script)}>
            <Copy className="size-3.5" />
          </Button>
        </div>
        <p className="text-muted-foreground">{scriptBehaviour(script)}</p>
        {inputs.length > 0 && (
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className={`${live ? "w-3/5" : ""} pb-0.5 font-medium`}>{tr("field-inspector-inputs")}</th>
                {live && <th className="pb-0.5 font-medium">{tr("field-inspector-input-value")}</th>}
              </tr>
            </thead>
            <tbody>
              {inputs.map((input, index) => (
                <tr key={`${input.label}:${index}`} className="border-t align-top">
                  <td className="py-0.5 pr-2">
                    <div className="truncate font-mono" title={input.label}>{input.label}</div>
                    <div className="truncate text-muted-foreground">{input.source}</div>
                  </td>
                  {live && (
                    <td className={`truncate py-0.5 ${input.modified ? "text-warning-text" : ""}`} title={input.value}>
                      {input.value === undefined ? <span className="text-muted-foreground">{tr("field-inspector-input-related")}</span> : input.value || "—"}
                      {input.modified && <span className="ml-1">{tr("field-inspector-input-modified")}</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {overridden && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-warning/40 px-2 py-1">
            <span>{tr("field-inspector-calculated")} <span className="font-mono">{override!.expected}</span></span>
            <span className="text-warning-text">{tr("field-inspector-current")} <span className="font-mono">{override!.actual ?? valuesByKey?.[field.dataKey] ?? ""}</span></span>
            {onResetOverride && (
              <Button type="button" size="sm" variant="outline" className="ml-auto h-6 px-2 text-xs" onClick={onResetOverride}>{tr("record-script-reset")}</Button>
            )}
          </div>
        )}
      </div>,
    );
  }
  if (field.isLink) {
    const table = field.linkTargetTable ?? "";
    origin.push(
      <div key="link" className="space-y-1.5">
        <p>{field.linkMode === LinkMode.Copied ? tr("field-inspector-copied-explain", { table }) : tr("field-inspector-lookup-explain", { table })}</p>
        {field.linkMode === LinkMode.Copied && savedVersion !== undefined && savedVersion !== null && String(savedVersion) !== "" && (
          <p className="text-muted-foreground">{tr("field-inspector-saved-version", { version: String(savedVersion) })}</p>
        )}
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
            <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => jump(linked.linkColumn)}>{tr("field-inspector-go-to-link")}</Button>
          )}
        </div>
        <p>{linked.mode === LinkMode.Copied ? tr("field-inspector-from-copied-explain")
          : linked.mode === LinkMode.Lookup ? tr("field-inspector-from-lookup-explain")
          : tr("field-inspector-from-explain")}</p>
      </div>,
    );
  }
  if (newerLink) {
    origin.push(
      <div key="newer" className="space-y-1">
        <p className="text-warning-text">{tr("field-inspector-newer-version", { version: newerLink.version })}</p>
        {newerLink.values.length > 0 && (
          <table className="w-full table-fixed border-collapse">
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
        {field.fixedCurrency && <p className="text-muted-foreground">{tr("field-inspector-fixed-currency", { currency: field.fixedCurrency })}</p>}
        {(field.conversionInputs?.length ?? 0) > 0 && (
          <div>
            <div className="text-muted-foreground">{tr("field-inspector-conversion-inputs")}</div>
            <ColumnRefs columns={field.conversionInputs!.map((dataKey) => ({ dataKey, name: nameOf(dataKey) }))} onJump={jump} />
          </div>
        )}
      </div>,
    );
  }
  if (kind === "ledger") {
    const operator = field.booleanLedger === 1 ? "ANY" : field.booleanLedger === 2 ? "ALL" : "";
    origin.push(
      <div key="ledger" className="space-y-1">
        <p>{tr("field-inspector-ledger-explain")}</p>
        {operator && <p className="text-muted-foreground">{tr("field-inspector-boolean-ledger", { operator })}</p>}
      </div>,
    );
  }
  if (kind === "child-reference" && field.childReference) {
    const path = field.childReference.column ? `${field.childReference.table}.${field.childReference.column}` : field.childReference.table;
    origin.push(<p key="children">{tr("field-inspector-children-explain", { path })}</p>);
  }
  if (kind === "readonly") origin.push(<p key="readonly">{tr("field-inspector-readonly-explain")}</p>);

  const lockedText = filterLocked ? tr("field-inspector-filter-locked") : validation?.locked ? tr("field-inspector-validation-locked") : "";
  const hasRules = rules.length > 0 || !!carryText || shownFacts.length > 0 || !!lockedText;

  return (
    <div className="space-y-3 text-xs">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="min-w-0 truncate text-sm font-semibold" title={field.originalDisplayName}>{field.originalDisplayName}</span>
          {tag && <span className="record-field-tag" data-tone={tag.tone} title={tag.title}>{tag.label}</span>}
          <span className="record-field-tag">{editabilityText(field, locked)}</span>
          {field.unique && <span className="record-field-tag">{tr("field-inspector-unique")}</span>}
          {field.rounded && <span className="record-field-tag">{tr("field-inspector-rounded")}</span>}
        </div>
        <div className="flex flex-wrap gap-x-2 font-mono text-muted-foreground">
          <span>{typeText}</span>
          {storageType && <span title={tr("field-inspector-storage-type")}>{tr("field-inspector-stored-as", { type: storageType })}</span>}
        </div>
      </header>
      {origin.length > 0 && <Section title={tr("field-inspector-how-it-works")}>{origin}</Section>}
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
          {shownFacts.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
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
export function FieldDetailsPopover(props: FieldInspectorCardProps) {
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
        <Button type="button" variant="ghost" size="xs" className="h-5 shrink-0 px-1.5 text-xs" title={tr("field-inspector-details-title", { column: props.field.originalDisplayName })}>
          <Info />
          {tr("field-inspector-details")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" side="top" className="max-h-[min(36rem,75vh)] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto p-3"
        aria-label={tr("field-inspector-details-title", { column: props.field.originalDisplayName })}
        onCloseAutoFocus={(event) => { if (keepFocusRef.current) event.preventDefault(); }}>
        <FieldInspectorCard {...props} onJumpToField={jump} />
      </PopoverContent>
    </Popover>
  );
}
