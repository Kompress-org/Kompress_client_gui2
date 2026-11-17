import { actionIn } from "@/lib/keybindings";
import { formatFieldValue } from "@/lib/temporal";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { translate as tr, translateError } from "@/i18n";
import { api } from "@/api/tauri";
import { useAuth } from "@/stores/app";
import { GripVertical, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { applyCarryMappings, beginNewRow, isCarryWritable, type FormStateShape } from "@/lib/forms/state";
import { carryDestinations, carryRulesFingerprint, carrySourceFields, carrySourceValues, type CarryMappings, type CarryTransfers } from "@/lib/forms/carryMappings";
import { cloneCarryForm, loadCarryForm, rememberedCarryForm } from "@/lib/forms/carryForm";
import { describeFieldBehaviour, type FieldBehaviour } from "@/lib/forms/behaviour";
import { registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { useConfirm } from "@/components/layout/ConfirmDialogProvider";

const RULES: FieldBehaviour[] = ["copy", "+1", "sticky", "today", "clear", "unset"];
const RULE_KEYS: Record<FieldBehaviour, string> = { copy: "carry-rule-copy", "+1": "carry-rule-increment", sticky: "carry-rule-sticky", today: "carry-rule-today", clear: "carry-rule-clear", unset: "carry-rule-remove" };

function previewForm(source: FormStateShape, target: FormStateShape, destination: ReturnType<typeof carryDestinations>[number], mappings: CarryMappings): FormStateShape {
  const next = cloneCarryForm(target);
  if (destination.kind === "self") {
    next.carryRules = {};
    next.carryTransfers = {};
    next.activeFilter = source.activeFilter;
  } else if (destination.kind === "child") {
    next.activeFilter = { freeQuery: "", lockedValues: { [destination.field!]: source.id } };
  } else {
    next.activeFilter = null;
  }
  beginNewRow(next);
  applyCarryMappings(next, mappings, carrySourceValues(source, mappings));
  return next;
}

export function CarryEditor({ profile, table, onSaved, onCancel }: { profile: string; table: string; onSaved: () => void; onCancel: () => void }) {
  const auth = useAuth();
  const confirm = useConfirm();
  const [source, setSource] = useState<FormStateShape | null>(null);
  const [target, setTarget] = useState<FormStateShape | null>(null);
  const [destinationKey, setDestinationKey] = useState("self");
  const [working, setWorking] = useState<CarryTransfers>({});
  const [saved, setSaved] = useState<CarryTransfers>({});
  const [sourceField, setSourceField] = useState("");
  const [targetField, setTargetField] = useState("");
  const [rule, setRule] = useState<FieldBehaviour>("copy");
  const [mappingSource, setMappingSource] = useState(false);
  const [sourceQuery, setSourceQuery] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [recordId, setRecordId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [ruleOptions, setRuleOptions] = useState<Record<string, FieldBehaviour[]>>({});
  const editorRef = useRef<HTMLDivElement>(null);
  const suppressSourceClick = useRef(false);
  const dragCleanup = useRef<(() => void) | null>(null);
  const [draggedField, setDraggedField] = useState("");
  const [dropField, setDropField] = useState("");
  const sourceRequest = useRef(0);
  const targetRequest = useRef(0);
  const dirty = carryRulesFingerprint(working) !== carryRulesFingerprint(saved);
  const destinations = useMemo(() => source ? carryDestinations(source) : [], [source]);
  const destination = destinations.find((item) => item.key === destinationKey);
  const mappings = working[destinationKey] ?? {};
  const connectedSources = new Set(Object.values(mappings).flatMap((mapping) => mapping.source ? [mapping.source] : []));
  const highlightedTarget = mappings[targetField]?.source ? targetField : "";
  const highlightedSource = draggedField || mappings[highlightedTarget]?.source || "";
  const preview = useMemo(() => {
    if (!source || !target || !destination) return { form: null, error: "" };
    try { return { form: previewForm(source, target, destination, mappings), error: "" }; }
    catch (cause) { return { form: null, error: translateError(cause) }; }
  }, [source, target, destination, mappings]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    void (async () => {
      const current = rememberedCarryForm(auth.serverId, auth.userId, profile, table)
        ?? await loadCarryForm(profile, table, auth.timezone);
      const transfers = await api.getCarryRules(`${current.ownerProfile}/${table}`);
      if (cancelled) return;
      current.carryTransfers = transfers;
      setSaved(transfers);
      setWorking(structuredClone(transfers));
      setSource(current);
      setDestinationKey("self");
      setRecordId(current.id);
    })().catch((cause) => { if (!cancelled) setError(translateError(cause)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; sourceRequest.current += 1; };
  }, [profile, table, auth.serverId, auth.userId, auth.timezone, reload]);

  useEffect(() => {
    const request = ++targetRequest.current;
    setTarget(null);
    setTargetField("");
    setSourceField("");
    setMappingSource(false);
    setRule("copy");
    if (!source || !destination) return;
    setError("");
    if (destination.kind === "self") { setTarget(cloneCarryForm(source)); return; }
    void (async () => {
      const next = rememberedCarryForm(auth.serverId, auth.userId, profile, destination.table)
        ?? await loadCarryForm(profile, destination.table, auth.timezone);
      next.carryTransfers = await api.getCarryRules(`${next.ownerProfile}/${next.tableName}`);
      if (targetRequest.current === request) setTarget(next);
    })().catch((cause) => { if (targetRequest.current === request) setError(translateError(cause)); });
    return () => { targetRequest.current += 1; };
  }, [source, destinationKey, profile, auth.serverId, auth.userId, auth.timezone, reload]);

  useEffect(() => {
    setRuleOptions({});
    if (!target) return;
    let cancelled = false;
    const fieldTypes = Object.fromEntries(target.fields.flatMap((field) => field.fieldType ? [[field.dataKey, field.fieldType]] : []));
    api.carryRuleOptions(fieldTypes)
      .then((options) => { if (!cancelled) setRuleOptions(options); })
      .catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [target]);

  useEffect(() => registerUnsavedDiscardHandler(() => setWorking(structuredClone(saved))), [saved]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);

  useEffect(() => () => dragCleanup.current?.(), [source, destinationKey]);

  function beginMappingDrag(event: ReactPointerEvent<HTMLButtonElement>, field: string) {
    if (event.button !== 0 || loading || saving || !target || !(event.target instanceof Element) || !event.target.closest("[data-carry-drag]")) return;
    dragCleanup.current?.();
    suppressSourceClick.current = false;
    const handle = event.currentTarget;
    const bounds = handle.getBoundingClientRect();
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const nextRule = rule === "+1" ? "+1" : "copy";
    let ghost: HTMLElement | null = null;
    let destinationField = "";
    handle.setPointerCapture(pointerId);
    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      if (!ghost && Math.hypot(pointer.clientX - startX, pointer.clientY - startY) < 5) return;
      if (!ghost) {
        ghost = handle.cloneNode(true) as HTMLElement;
        ghost.removeAttribute("data-carry-field");
        ghost.setAttribute("aria-hidden", "true");
        ghost.inert = true;
        ghost.classList.add("bg-background", "shadow-xl", "ring-2", "ring-primary");
        Object.assign(ghost.style, { position: "fixed", left: "0", top: "0", width: `${Math.min(bounds.width, 360)}px`, pointerEvents: "none", zIndex: "9999", margin: "0" });
        document.body.appendChild(ghost);
        suppressSourceClick.current = true;
        setDraggedField(field);
        setSourceField(field);
        setRule(nextRule);
      }
      ghost.style.transform = `translate(${pointer.clientX + 14}px, ${pointer.clientY - bounds.height / 2}px)`;
      const hovered = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest<HTMLElement>("[data-carry-drop]");
      destinationField = hovered && editorRef.current?.contains(hovered) ? hovered.dataset.carryDrop ?? "" : "";
      setDropField(destinationField);
    };
    const cleanup = () => {
      ghost?.remove();
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("blur", cleanup);
      setDraggedField("");
      setDropField("");
      dragCleanup.current = null;
    };
    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      move(pointer);
      if (ghost && destinationField && apply(destinationField, nextRule, field)) {
        setTargetField(destinationField);
      }
      cleanup();
    };
    const cancel = (pointer: PointerEvent) => { if (pointer.pointerId === pointerId) cleanup(); };
    const keydown = (key: globalThis.KeyboardEvent) => { if (actionIn(key, "general") === "exit") cleanup(); };
    dragCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", keydown);
    window.addEventListener("blur", cleanup);
  }

  async function loadSourceRecord() {
    if (!recordId.trim()) return;
    const request = ++sourceRequest.current;
    setLoading(true);
    setError("");
    try {
      const next = await loadCarryForm(profile, table, auth.timezone, recordId.trim());
      if (sourceRequest.current !== request) return;
      setSource(next);
      if (!carryDestinations(next).some((item) => item.key === destinationKey)) setDestinationKey("self");
    } catch (cause) { if (sourceRequest.current === request) setError(translateError(cause)); }
    finally { if (sourceRequest.current === request) setLoading(false); }
  }

  function apply(key: string, nextRule = rule, from = sourceField) {
    if (!source || !target || !destination) return;
    const next = { ...mappings };
    if (nextRule === "unset") delete next[key];
    else {
      if ((nextRule === "copy" || nextRule === "+1") && !from) { setError(tr("carry-select-source")); return; }
      next[key] = { rule: nextRule, ...((nextRule === "copy" || nextRule === "+1") ? { source: from } : {}) };
    }
    try {
      previewForm(source, target, destination, next);
      setWorking({ ...working, [destinationKey]: next });
      if (nextRule === "unset") {
        if (targetField === key) {
          setTargetField("");
          setSourceField("");
        }
      }
      setError("");
      setMappingSource(false);
      return true;
    } catch (cause) { setError(translateError(cause)); }
  }

  async function save() {
    if (!source || !target || preview.error || saving || loading) return;
    setSaving(true);
    setError("");
    try {
      const ownerProfile = source.ownerProfile;
      const result = await api.saveCarryRules(`${ownerProfile}/${table}`, working, saved);
      setSaved(result);
      setWorking(structuredClone(result));
      window.dispatchEvent(new CustomEvent("carry-rules-saved", { detail: { profile: ownerProfile, table, transfers: result } }));
      onSaved();
    } catch (cause) { setError(translateError(cause)); }
    finally { setSaving(false); }
  }

  function navigateFields(event: KeyboardEvent<HTMLElement>) {
    const action = actionIn(event.nativeEvent, "carry_fields");
    if (!["move_down", "move_up", "move_first_line", "move_last_line"].includes(action ?? "")) return;
    if (!(event.target instanceof HTMLButtonElement) || !event.target.hasAttribute("data-carry-field")) return;
    const fields = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-carry-field]:not(:disabled)"));
    const index = fields.indexOf(event.target);
    const next = action === "move_first_line" ? 0 : action === "move_last_line" ? fields.length - 1 : Math.max(0, Math.min(fields.length - 1, index + (action === "move_down" ? 1 : -1)));
    event.preventDefault();
    fields[next]?.focus();
  }

  const destinationLabel = (item: NonNullable<typeof destination>) => item.kind === "self"
    ? tr("carry-same-table") : tr(item.kind === "child" ? "carry-child-table" : "carry-link-table", { table: item.table, field: item.field ?? "" });
  const targetPreview = preview.form ?? target;
  const ruleExample = (value: FieldBehaviour) => tr(`carry-example-${value === "+1" ? "increment" : value}`);
  const sourceRows = source ? carrySourceFields(source).map((field) => field.dataKey) : [];
  const sampleValue = (dataKey: string, offset = 0) => {
    const row = sourceRows.indexOf(dataKey) + 1;
    if (row === 0) return "";
    let letters = "";
    for (let rest = row; rest > 0; rest = Math.floor((rest - 1) / 26)) letters = String.fromCharCode(65 + (rest - 1) % 26) + letters;
    return `${letters}${row + offset}`;
  };
  const mappingExample = (mapping: CarryMappings[string]) => (mapping.rule === "copy" || mapping.rule === "+1") && mapping.source
    ? sampleValue(mapping.source, mapping.rule === "+1" ? 1 : 0) || ruleExample(mapping.rule)
    : ruleExample(mapping.rule);

  return (
    <div ref={editorRef} className="space-y-3" data-dirty={dirty ? "true" : undefined}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <Label htmlFor="carry-destination" className="shrink-0">{tr("carry-destination")}</Label>
          <Select value={destinationKey} onValueChange={setDestinationKey} disabled={loading || saving}>
            <SelectTrigger id="carry-destination" className="h-8 w-72 max-w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{destinations.map((item) => <SelectItem key={item.key} value={item.key}>{destinationLabel(item)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Label htmlFor="carry-record" className="shrink-0">{tr("carry-source-record")}</Label>
          <Input id="carry-record" value={recordId} onChange={(event) => setRecordId(event.target.value)} className="h-8 w-24" disabled={loading || saving} />
          <Button variant="outline" size="sm" onClick={() => void loadSourceRecord()} disabled={loading || saving || !recordId.trim()}>{tr("carry-load-record")}</Button>
        </div>
      </div>
      {(error || preview.error) && <ErrorAlert>{error || preview.error}</ErrorAlert>}
      {(loading || (source && !target && !error)) ? <Skeleton className="h-64 w-full" /> : !source || !targetPreview ? (
        <Button variant="outline" onClick={() => {
          void (async () => {
            if (!dirty || await confirm({
              title: tr("common-retry"),
              description: tr("carry-discard"),
              destructive: true,
            })) setReload((value) => value + 1);
          })();
        }}>{tr("common-retry")}</Button>
      ) : (
        <div className="layout-fields grid gap-3">
          <section className="min-w-0 rounded-md border" aria-labelledby="carry-source-heading" onKeyDown={navigateFields}>
            <div className="space-y-2 border-b p-3">
              <h3 id="carry-source-heading" className="font-medium">{tr("carry-source")} · {source.tableName}</h3>
              <Input value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("carry-search-source")} />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto p-1">
              {carrySourceFields(source).filter((field) => field.displayName.toLocaleLowerCase().includes(sourceQuery.toLocaleLowerCase())).map((field) => (
                <button type="button" data-carry-field key={field.dataKey} aria-pressed={highlightedSource === field.dataKey} disabled={saving || loading} onPointerDown={(event) => beginMappingDrag(event, field.dataKey)} className={`flex w-full min-w-0 items-center gap-3 select-text rounded px-3 py-1.5 text-left text-sm transition-colors duration-100 hover:bg-muted ${draggedField === field.dataKey ? "opacity-50" : ""} ${highlightedSource === field.dataKey ? "bg-primary-surface text-primary-surface-foreground ring-2 ring-inset ring-primary" : connectedSources.has(field.dataKey) ? "bg-warning-surface text-warning-surface-foreground ring-1 ring-inset ring-warning/40" : ""}`} onClick={() => {
                  if (suppressSourceClick.current) { suppressSourceClick.current = false; return; }
                  setMappingSource(true);
                  setSourceField(field.dataKey);
                  setRule("copy");
                  setTargetField(Object.keys(mappings).find((key) => mappings[key].source === field.dataKey) ?? "");
                }}>
                  <span data-carry-drag className="shrink-0 touch-none cursor-grab active:cursor-grabbing" aria-hidden="true"><GripVertical className="h-4 w-4 text-muted-foreground" /></span>
                  <span className="w-32 shrink-0 truncate font-medium" title={field.displayName}>{field.displayName}</span>
                  <span className="min-w-0 flex-1 truncate rounded border bg-background px-2 py-1 text-muted-foreground" title={formatFieldValue(source.values[source.fields.findIndex((item) => item.dataKey === field.dataKey)] ?? "", field.dataType)}>{formatFieldValue(source.values[source.fields.findIndex((item) => item.dataKey === field.dataKey)] ?? "", field.dataType) || sampleValue(field.dataKey)}</span>
                </button>
              ))}
              {!carrySourceFields(source).some((field) => field.displayName.toLocaleLowerCase().includes(sourceQuery.toLocaleLowerCase())) && <p className="p-3 text-sm text-muted-foreground">{tr("table-inspect-no-matches")}</p>}
            </div>
          </section>
          <section className="min-w-0 rounded-md border" aria-labelledby="carry-target-heading" onKeyDown={navigateFields}>
            <div className="space-y-2 border-b p-3">
              <h3 id="carry-target-heading" className="font-medium">{tr("carry-new-entry")} · {targetPreview.tableName}</h3>
              <Input value={targetQuery} onChange={(event) => setTargetQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("carry-search-target")} />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto p-1">
              {targetPreview.fields.filter((field) => !field.childReference && !field.dataKey.startsWith("__link_display_") && field.displayName.toLocaleLowerCase().includes(targetQuery.toLocaleLowerCase())).map((field) => {
                const index = targetPreview.fields.findIndex((item) => item.dataKey === field.dataKey);
                const writable = isCarryWritable(targetPreview, index);
                const mapping = mappings[field.dataKey];
                // Where the value comes from, unless it is this same field of this same table.
                const sourceName = mapping?.source && (destination?.kind !== "self" || mapping.source !== field.dataKey)
                  ? source.fields.find((item) => item.dataKey === mapping.source)?.displayName ?? mapping.source : "";
                return <div key={field.dataKey} data-carry-drop={writable && !saving && !loading ? field.dataKey : undefined} className={`flex min-w-0 items-center gap-2 rounded border-b pr-3 transition-colors duration-100 last:border-b-0 ${!draggedField && highlightedTarget !== field.dataKey && !saving && !loading && (writable || mapping) ? "hover:bg-muted" : ""} ${dropField === field.dataKey ? "bg-primary-surface text-primary-surface-foreground ring-2 ring-inset ring-primary" : highlightedTarget === field.dataKey ? "bg-primary-surface text-primary-surface-foreground ring-2 ring-inset ring-primary" : mapping?.source ? "bg-warning-surface text-warning-surface-foreground ring-1 ring-inset ring-warning/40" : ""}`}>
                  <button type="button" data-carry-field aria-pressed={highlightedTarget === field.dataKey} disabled={saving || loading || (!writable && !mapping)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-1.5 text-left text-sm disabled:opacity-50" onClick={() => {
                    setTargetField(field.dataKey);
                    setMappingSource(false);
                    setRule(mapping?.rule ?? "copy");
                    setSourceField(mapping?.source ?? "");
                  }}>
                    <span className="flex w-32 shrink-0 flex-col">
                      <span className="truncate font-medium" title={`${field.displayName}${!writable ? ` · ${tr("carry-locked")}` : ""}`}>{field.displayName}{!writable && ` · ${tr("carry-locked")}`}</span>
                      {sourceName && <span className="truncate text-xs text-primary-text" title={`${sourceName} → ${field.displayName}`}>← {sourceName}</span>}
                    </span>
                    <span className="min-w-20 flex-1 truncate rounded border bg-background px-2 py-1 text-muted-foreground" title={mapping ? `${describeFieldBehaviour(mapping.rule)} · ${ruleExample(mapping.rule)}` : tr("carry-example-unset")}>{formatFieldValue(targetPreview.values[index] ?? "", field.dataType) || (mapping ? mappingExample(mapping) : " ")}</span>
                  </button>
                  {mapping && (
                    <div className="flex shrink-0 items-center gap-2">
                      <Select value={mapping?.rule ?? ""} onValueChange={(value) => {
                        setTargetField(field.dataKey);
                        const nextRule = value as FieldBehaviour;
                        const from = mappingSource ? sourceField : mapping?.source ?? (destination?.kind === "self" ? field.dataKey : sourceField);
                        setRule(nextRule);
                        setSourceField(from ?? "");
                        apply(field.dataKey, nextRule, from);
                      }} disabled={saving || loading}>
                        <SelectTrigger className="h-8 w-44 min-w-0" aria-label={`${field.displayName}: ${tr("carry-rule")}`}><SelectValue placeholder={tr("carry-no-rule")}>{mapping ? tr(RULE_KEYS[mapping.rule]) : tr("carry-no-rule")}</SelectValue></SelectTrigger>
                        <SelectContent>{RULES.filter((value) => writable && value !== "clear" && value !== "unset" && (ruleOptions[field.dataKey] ?? []).includes(value)).map((value) => <SelectItem key={value} value={value} textValue={tr(RULE_KEYS[value])}><span>{tr(RULE_KEYS[value])}</span><span className="ml-2 text-xs text-muted-foreground">{ruleExample(value)}</span></SelectItem>)}</SelectContent>
                      </Select>
                      <Button variant="ghost" size="icon-sm" disabled={saving || loading} onClick={() => apply(field.dataKey, "unset")} aria-label={`${field.displayName}: ${tr("carry-rule-remove")}`} title={tr("carry-rule-remove")}><X /></Button>
                    </div>
                  )}
                </div>;

              })}
              {!targetPreview.fields.some((field) => !field.childReference && !field.dataKey.startsWith("__link_display_") && field.displayName.toLocaleLowerCase().includes(targetQuery.toLocaleLowerCase())) && <p className="p-3 text-sm text-muted-foreground">{tr("table-inspect-no-matches")}</p>}
            </div>
          </section>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button className="ml-auto" size="sm" onClick={() => void save()} disabled={loading || saving || !target || !dirty || !!preview.error}>{tr("carry-save-rules")}</Button>
        <Button variant="outline" size="sm" disabled={saving} onClick={() => {
          void (async () => {
            if (dirty && !await confirm({
              title: tr("common-cancel"),
              description: tr("carry-discard"),
              destructive: true,
            })) return;
          setWorking(structuredClone(saved));
          setMappingSource(false);
          setSourceField("");
          setTargetField("");
          setRule("copy");
          setError("");
          onCancel();
          })();
        }}>{tr("common-cancel")}</Button>
      </div>
    </div>
  );
}
