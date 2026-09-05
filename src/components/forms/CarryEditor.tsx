import { useEffect, useMemo, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { api } from "@/api/tauri";
import { useAuth } from "@/stores/app";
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
  const [side, setSide] = useState<"source" | "target">("source");
  const [sourceQuery, setSourceQuery] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [recordId, setRecordId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const sourceRequest = useRef(0);
  const targetRequest = useRef(0);
  const sourceSearch = useRef<HTMLInputElement>(null);
  const targetSearch = useRef<HTMLInputElement>(null);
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
      const transfers = await api.getCarryRules(`${profile}/${table}`);
      const current = rememberedCarryForm(auth.serverId, auth.username, profile, table)
        ?? await loadCarryForm(profile, table, auth.timezone);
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

  async function loadSourceRecord() {
    if (!recordId.trim()) return;
    const request = ++sourceRequest.current;
    setLoading(true);
    setError("");
    try {
      const next = await loadCarryForm(profile, table, auth.timezone, recordId.trim());
      if (sourceRequest.current !== request) return;
      setSource(next);
      setDestinationKey("self");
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
    } catch (cause) { setError(translateError(cause)); }
  }

  async function save() {
    if (!source || !target || preview.error || saving || loading) return;
    setSaving(true);
    setError("");
    try {
      const result = await api.saveCarryRules(`${profile}/${table}`, working, saved);
      setSource((current) => current ? { ...current, carryTransfers: result } : current);
      setSaved(result);
      setWorking(structuredClone(result));
      window.dispatchEvent(new CustomEvent("carry-rules-saved", { detail: { profile, table, transfers: result } }));
      onSaved();
    } catch (cause) { setError(translateError(cause)); }
    finally { setSaving(false); }
  }

  const destinationLabel = (item: NonNullable<typeof destination>) => item.kind === "self"
    ? tr("carry-same-table") : tr(item.kind === "child" ? "carry-child-table" : "carry-link-table", { table: item.table, field: item.field ?? "" });
  const targetPreview = preview.form ?? target;

  return (
    <div className="space-y-3" data-dirty={dirty ? "true" : undefined}>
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
        <div className="grid gap-3 md:grid-cols-2">
          <section className="min-w-0 rounded-md border" aria-labelledby="carry-source-heading">
            <div className="space-y-2 border-b p-3">
              <h3 id="carry-source-heading" className="font-medium">{tr("carry-source")} · {source.tableName}</h3>
              <Input ref={sourceSearch} onFocus={() => setSide("source")} value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("carry-search-source")} />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto p-1">
              {carrySourceFields(source).filter((field) => field.displayName.toLocaleLowerCase().includes(sourceQuery.toLocaleLowerCase())).map((field) => (
                <button type="button" key={field.dataKey} aria-pressed={sourceField === field.dataKey} disabled={saving} className={`block w-full rounded p-3 text-left text-sm hover:bg-muted ${sourceField === field.dataKey ? "bg-primary/10 ring-1 ring-inset ring-primary" : ""}`} onClick={() => {
                  setSide("source");
                  setSourceField(field.dataKey);
                  setRule("copy");
                  if (targetPreview.fields.some((item) => item.dataKey === field.dataKey)) setTargetField(field.dataKey);
                }}>
                  <span className="block break-words font-medium">{field.displayName}</span>
                  <span className="block break-words whitespace-pre-wrap text-muted-foreground">{source.values[source.fields.findIndex((item) => item.dataKey === field.dataKey)] || "—"}</span>
                </button>
              ))}
              {!carrySourceFields(source).some((field) => field.displayName.toLocaleLowerCase().includes(sourceQuery.toLocaleLowerCase())) && <p className="p-3 text-sm text-muted-foreground">{tr("table-inspect-no-matches")}</p>}
            </div>
          </section>
          <section className="min-w-0 rounded-md border" aria-labelledby="carry-target-heading">
            <div className="space-y-2 border-b p-3">
              <h3 id="carry-target-heading" className="font-medium">{tr("carry-new-entry")} · {targetPreview.tableName}</h3>
              <Input ref={targetSearch} onFocus={() => setSide("target")} value={targetQuery} onChange={(event) => setTargetQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("carry-search-target")} />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto p-1">
              {targetPreview.fields.filter((field) => !field.childReference && !field.dataKey.startsWith("__link_display_") && field.displayName.toLocaleLowerCase().includes(targetQuery.toLocaleLowerCase())).map((field) => {
                const index = targetPreview.fields.findIndex((item) => item.dataKey === field.dataKey);
                const writable = isCarryWritable(targetPreview, index);
                const mapping = mappings[field.dataKey];
                return <button type="button" key={field.dataKey} aria-pressed={targetField === field.dataKey} disabled={saving || loading || (!writable && !mapping)} className={`block w-full rounded p-3 text-left text-sm hover:bg-muted disabled:opacity-50 ${targetField === field.dataKey ? "bg-primary/10 ring-1 ring-inset ring-primary" : ""}`} onClick={() => {
                  setSide("target");
                  setTargetField(field.dataKey);
                  if (!writable && mapping) { setRule("unset"); setSourceField(""); }
                  else if (sourceField || (rule !== "copy" && rule !== "+1")) apply(field.dataKey);
                  else if (mapping) { setRule(mapping.rule); setSourceField(mapping.source ?? ""); }
                }}>
                  <span className="block break-words font-medium">{field.displayName}{!writable && ` · ${tr("carry-locked")}`}</span>
                  <span className="block break-words whitespace-pre-wrap text-muted-foreground">{targetPreview.values[index] || "—"}</span>
                  {mapping && <span className="block break-words text-xs text-primary">{mapping.source ? `← ${mapping.source} · ` : ""}{tr(RULE_KEYS[mapping.rule])}</span>}
                </button>;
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
          (nextSide === "source" ? sourceSearch : targetSearch).current?.focus();
        }} disabled={loading || saving || !target}>{tr("carry-switch-side")}</Button>
        <Select value={rule} onValueChange={(value) => {
          const next = value as FieldBehaviour;
          setRule(next);
          if (targetField) apply(targetField, next);
        }} disabled={saving || loading || !target}>
          <SelectTrigger aria-label={tr("carry-rule")} className="h-8 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{RULES.map((value) => <SelectItem key={value} value={value}>{tr(RULE_KEYS[value])}</SelectItem>)}</SelectContent>
        </Select>
        <span className="min-w-0 flex-1 break-words text-xs text-muted-foreground">{sourceField && targetField ? `${sourceField} → ${targetField}` : ""}{dirty ? ` · ${tr("carry-unsaved")}` : ""}</span>
        <Button size="sm" onClick={() => void save()} disabled={loading || saving || !target || !!preview.error}>{tr("carry-save-rules")}</Button>
        <Button variant="outline" size="sm" disabled={saving} onClick={() => {
          if (dirty && !window.confirm(tr("carry-discard"))) return;
          setWorking(structuredClone(saved));
          setError("");
          onCancel();
        }}>{tr("common-cancel")}</Button>
      </div>
    </div>
  );
}
