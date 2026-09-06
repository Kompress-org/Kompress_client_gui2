import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { translate as tr, translateError } from "@/i18n";
import { api } from "@/api/tauri";
import { useAuth } from "@/stores/app";
import { GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { applyCarryMappings, beginNewRow, isCarryWritable, type FormStateShape } from "@/lib/forms/state";
import { carryDestinations, carryRulesFingerprint, carrySourceFields, carrySourceValues, type CarryMappings, type CarryTransfers } from "@/lib/forms/carryMappings";
import { cloneCarryForm, loadCarryForm, rememberedCarryForm } from "@/lib/forms/carryForm";
import type { FieldBehaviour } from "@/lib/forms/behaviour";
import { registerUnsavedDiscardHandler } from "@/lib/unsaved";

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
  const [source, setSource] = useState<FormStateShape | null>(null);
  const [target, setTarget] = useState<FormStateShape | null>(null);
  const [destinationKey, setDestinationKey] = useState("self");
  const [working, setWorking] = useState<CarryTransfers>({});
  const [saved, setSaved] = useState<CarryTransfers>({});
  const [sourceField, setSourceField] = useState("");
  const [targetField, setTargetField] = useState("");
  const [rule, setRule] = useState<FieldBehaviour>("copy");
  const [mappingSource, setMappingSource] = useState(false);
  const [side, setSide] = useState<"source" | "target">("source");
  const [sourceQuery, setSourceQuery] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [recordId, setRecordId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const editorRef = useRef<HTMLDivElement>(null);
  const suppressSourceClick = useRef(false);
  const dragCleanup = useRef<(() => void) | null>(null);
  const [draggedField, setDraggedField] = useState("");
  const [dropField, setDropField] = useState("");
  const [mappedField, setMappedField] = useState("");
  const sourceRequest = useRef(0);
  const targetRequest = useRef(0);
  const dirty = carryRulesFingerprint(working) !== carryRulesFingerprint(saved);
  const destinations = useMemo(() => source ? carryDestinations(source) : [], [source]);
  const destination = destinations.find((item) => item.key === destinationKey);
  const mappings = working[destinationKey] ?? {};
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
      const current = rememberedCarryForm(auth.serverId, auth.username, profile, table)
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
  }, [profile, table, auth.serverId, auth.username, auth.timezone, reload]);

  useEffect(() => {
    const request = ++targetRequest.current;
    setTarget(null);
    setTargetField("");
    setSourceField("");
    setMappingSource(false);
    setSide("source");
    setRule("copy");
    if (!source || !destination) return;
    setError("");
    if (destination.kind === "self") { setTarget(cloneCarryForm(source)); return; }
    void (async () => {
      const next = rememberedCarryForm(auth.serverId, auth.username, profile, destination.table)
        ?? await loadCarryForm(profile, destination.table, auth.timezone);
      next.carryTransfers = await api.getCarryRules(`${next.ownerProfile}/${next.tableName}`);
      if (targetRequest.current === request) setTarget(next);
    })().catch((cause) => { if (targetRequest.current === request) setError(translateError(cause)); });
    return () => { targetRequest.current += 1; };
  }, [source, destinationKey, profile, auth.serverId, auth.username, auth.timezone, reload]);

  useEffect(() => registerUnsavedDiscardHandler(() => setWorking(structuredClone(saved))), [saved]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);

  useEffect(() => () => dragCleanup.current?.(), [source, destinationKey]);
  useEffect(() => {
    if (!mappedField) return;
    const timer = window.setTimeout(() => setMappedField(""), 650);
    return () => window.clearTimeout(timer);
  }, [mappedField]);

  function beginMappingDrag(event: ReactPointerEvent<HTMLButtonElement>, field: string) {
    if (event.button !== 0 || loading || saving || !target) return;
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
        setSide("target");
      }
      ghost.style.transform = `translate(${pointer.clientX + 14}px, ${pointer.clientY + 14}px)`;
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
        setMappedField(destinationField);
      }
      cleanup();
    };
    const cancel = (pointer: PointerEvent) => { if (pointer.pointerId === pointerId) cleanup(); };
    const keydown = (key: globalThis.KeyboardEvent) => { if (key.key === "Escape") cleanup(); };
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
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    if (!(event.target instanceof HTMLButtonElement) || !event.target.hasAttribute("data-carry-field")) return;
    const fields = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-carry-field]:not(:disabled)"));
    const index = fields.indexOf(event.target);
    const next = event.key === "Home" ? 0 : event.key === "End" ? fields.length - 1 : Math.max(0, Math.min(fields.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)));
    event.preventDefault();
    fields[next]?.focus();
  }

  const destinationLabel = (item: NonNullable<typeof destination>) => item.kind === "self"
    ? tr("carry-same-table") : tr(item.kind === "child" ? "carry-child-table" : "carry-link-table", { table: item.table, field: item.field ?? "" });
  const targetPreview = preview.form ?? target;

  return (
    <div ref={editorRef} className="space-y-3" data-dirty={dirty ? "true" : undefined}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1 space-y-1">
          <Label htmlFor="carry-destination">{tr("carry-destination")}</Label>
          <Select value={destinationKey} onValueChange={setDestinationKey} disabled={loading || saving}>
            <SelectTrigger id="carry-destination" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{destinations.map((item) => <SelectItem key={item.key} value={item.key}>{destinationLabel(item)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="carry-record">{tr("carry-source-record")}</Label>
          <div className="flex gap-2">
            <Input id="carry-record" value={recordId} onChange={(event) => setRecordId(event.target.value)} className="w-32" disabled={loading || saving} />
            <Button variant="outline" onClick={() => void loadSourceRecord()} disabled={loading || saving || !recordId.trim()}>{tr("carry-load-record")}</Button>
          </div>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{tr("carry-instructions")}</p>
      {(error || preview.error) && <Alert variant="destructive"><AlertDescription>{error || preview.error}</AlertDescription></Alert>}
      {(loading || (source && !target && !error)) ? <Skeleton className="h-64 w-full" /> : !source || !targetPreview ? (
        <Button variant="outline" onClick={() => {
          if (!dirty || window.confirm(tr("carry-discard"))) setReload((value) => value + 1);
        }}>{tr("common-retry")}</Button>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <section className={`min-w-0 rounded-md border ${side === "source" ? "border-primary" : ""}`} aria-labelledby="carry-source-heading" onKeyDown={navigateFields}>
            <div className="space-y-2 border-b p-3">
              <h3 id="carry-source-heading" className="font-medium">{tr("carry-source")} · {source.tableName}</h3>
              <Input onFocus={() => setSide("source")} value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("carry-search-source")} />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto p-1">
              {carrySourceFields(source).filter((field) => field.displayName.toLocaleLowerCase().includes(sourceQuery.toLocaleLowerCase())).map((field) => (
                <button type="button" data-carry-field key={field.dataKey} aria-pressed={sourceField === field.dataKey} disabled={saving || loading} onPointerDown={(event) => beginMappingDrag(event, field.dataKey)} className={`flex w-full min-w-0 items-center gap-3 touch-none select-none cursor-grab active:cursor-grabbing rounded px-3 py-1.5 text-left text-sm transition-colors duration-100 hover:bg-muted ${draggedField === field.dataKey ? "opacity-50" : ""} ${sourceField === field.dataKey ? "bg-primary/10 ring-1 ring-inset ring-primary" : ""}`} onClick={() => {
                  if (suppressSourceClick.current) { suppressSourceClick.current = false; return; }
                  setSide("source");
                  setMappingSource(true);
                  setSourceField(field.dataKey);
                  setRule("copy");
                  setTargetField(targetPreview.fields.find((item, index) => item.dataKey === field.dataKey && isCarryWritable(targetPreview, index))?.dataKey ?? "");
                }}>
                  <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="w-32 shrink-0 truncate font-medium" title={field.displayName}>{field.displayName}</span>
                  <span className="min-w-0 flex-1 truncate rounded border bg-background px-2 py-1 text-muted-foreground" title={source.values[source.fields.findIndex((item) => item.dataKey === field.dataKey)]}>{source.values[source.fields.findIndex((item) => item.dataKey === field.dataKey)] || "—"}</span>
                </button>
              ))}
              {!carrySourceFields(source).some((field) => field.displayName.toLocaleLowerCase().includes(sourceQuery.toLocaleLowerCase())) && <p className="p-3 text-sm text-muted-foreground">{tr("table-inspect-no-matches")}</p>}
            </div>
          </section>
          <section className={`min-w-0 rounded-md border ${side === "target" ? "border-primary" : ""}`} aria-labelledby="carry-target-heading" onKeyDown={navigateFields}>
            <div className="space-y-2 border-b p-3">
              <h3 id="carry-target-heading" className="font-medium">{tr("carry-new-entry")} · {targetPreview.tableName}</h3>
              <Input onFocus={() => setSide("target")} value={targetQuery} onChange={(event) => setTargetQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("carry-search-target")} />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto p-1">
              {targetPreview.fields.filter((field) => !field.childReference && !field.dataKey.startsWith("__link_display_") && field.displayName.toLocaleLowerCase().includes(targetQuery.toLocaleLowerCase())).map((field) => {
                const index = targetPreview.fields.findIndex((item) => item.dataKey === field.dataKey);
                const writable = isCarryWritable(targetPreview, index);
                const mapping = mappings[field.dataKey];
                return <div key={field.dataKey} data-carry-drop={writable && !saving && !loading ? field.dataKey : undefined} className={`flex min-w-0 items-center gap-2 rounded border-b pr-3 transition-colors duration-100 last:border-b-0 ${dropField === field.dataKey ? "bg-primary/20 ring-2 ring-inset ring-primary" : mappedField === field.dataKey ? "bg-green-500/20 ring-2 ring-inset ring-green-500" : draggedField && writable ? "bg-primary/5" : ""} ${targetField === field.dataKey ? "bg-primary/10 ring-1 ring-inset ring-primary" : ""}`}>
                  <button type="button" data-carry-field aria-pressed={targetField === field.dataKey} disabled={saving || loading || (!writable && !mapping)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50" onClick={() => {
                    setSide("target");
                    setTargetField(field.dataKey);
                    setMappingSource(false);
                    setRule(mapping?.rule ?? "copy");
                    setSourceField(mapping?.source ?? "");
                  }}>
                    <span className="w-32 shrink-0 truncate font-medium" title={`${field.displayName}${!writable ? ` · ${tr("carry-locked")}` : ""}`}>{field.displayName}{!writable && ` · ${tr("carry-locked")}`}</span>
                    <span className="min-w-0 flex-1 truncate rounded border bg-background px-2 py-1 text-muted-foreground" title={targetPreview.values[index]}>{targetPreview.values[index] || "—"}</span>
                    {mapping && <span className="max-w-28 truncate text-xs text-primary" title={`${mapping.source ? `← ${mapping.source} · ` : ""}${tr(RULE_KEYS[mapping.rule])}`}>{mapping.source ? `← ${mapping.source} · ` : ""}{tr(RULE_KEYS[mapping.rule])}</span>}
                  </button>
                  {(writable || mapping) && (
                    <div className="flex shrink-0 items-center gap-2">
                      <Select value={mapping?.rule ?? ""} onValueChange={(value) => {
                        setTargetField(field.dataKey);
                        setSide("target");
                        const nextRule = value as FieldBehaviour;
                        const from = mappingSource ? sourceField : mapping?.source ?? (destination?.kind === "self" ? field.dataKey : sourceField);
                        setRule(nextRule);
                        setSourceField(from ?? "");
                        apply(field.dataKey, nextRule, from);
                      }} disabled={saving || loading}>
                        <SelectTrigger className="h-8 w-36" aria-label={`${field.displayName}: ${tr("carry-rule")}`}><SelectValue placeholder={tr("carry-no-rule")} /></SelectTrigger>
                        <SelectContent>{RULES.filter((value) => value === "unset" ? !!mapping : writable).map((value) => <SelectItem key={value} value={value}>{tr(RULE_KEYS[value])}</SelectItem>)}</SelectContent>
                      </Select>
                      {mapping && <Button variant="ghost" size="sm" disabled={saving || loading} onClick={() => apply(field.dataKey, "unset")}>{tr("carry-rule-remove")}</Button>}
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
        <Button variant="outline" size="sm" onClick={() => {
          const nextSide = side === "source" ? "target" : "source";
          setSide(nextSide);
        }} disabled={loading || saving || !target}>{tr("carry-switch-side")}</Button>
        <Select value={rule} onValueChange={(value) => {
          const next = value as FieldBehaviour;
          setRule(next);
        }} disabled={saving || loading || !target}>
          <SelectTrigger aria-label={tr("carry-rule")} className="h-8 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{RULES.filter((value) => value !== "unset" || !!mappings[targetField]).map((value) => <SelectItem key={value} value={value}>{tr(RULE_KEYS[value])}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" size="sm" disabled={saving || loading || !targetField || !target || ((rule === "copy" || rule === "+1") && !sourceField)} onClick={() => {
          if (apply(targetField)) setSide("source");
        }}>{tr("carry-apply-rule")}</Button>
        <span role="status" className="min-w-0 flex-1 break-words text-xs text-muted-foreground">{sourceField && targetField ? `${sourceField} → ${targetField}` : ""}{dirty ? ` · ${tr("carry-unsaved")}` : ""}</span>
        <Button size="sm" onClick={() => void save()} disabled={loading || saving || !target || !dirty || !!preview.error}>{tr("carry-save-rules")}</Button>
        <Button variant="outline" size="sm" disabled={saving} onClick={() => {
          if (dirty && !window.confirm(tr("carry-discard"))) return;
          setWorking(structuredClone(saved));
          setMappingSource(false);
          setSourceField("");
          setTargetField("");
          setRule("copy");
          setSide("source");
          setError("");
          onCancel();
        }}>{tr("common-cancel")}</Button>
      </div>
    </div>
  );
}
