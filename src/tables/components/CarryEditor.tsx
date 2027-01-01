import { actionIn } from "@/shared/keybindings/keybindings";
import { formatFieldValue } from "@/shared/temporal/temporal";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { translate as tr, translateError } from "@/i18n";
import { tablesApi, type CarryRulesResponse } from "@/tables/api";
import { useAuth } from "@/auth/store";
import { useCarryRulesUpdate, useWorkspace } from "@/workspace/store";
import { GripVertical, X } from "lucide-react";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Skeleton } from "@/shared/ui/skeleton";
import { applyCarryMappings, beginNewRow, isCarryWritable, type FormStateShape } from "@/records/lib/state";
import { carryDestinationKey, carryDestinations, carryFieldsFor, carryRuleDifferences, carryRulesFingerprint, carrySourceFields, carrySourceValues, type CarryDefaultChange, type CarryDestination, type CarryFields, type CarryRule, type CarryRuleKind, type CarryScope, type CarryTransfer } from "@/tables/lib/carryMappings";
import { cloneCarryForm, loadCarryForm, rememberedCarryForm } from "@/tables/lib/carryForm";
import { personalCarryReset } from "@/tables/lib/personalCarryReset";
import type { Int64 } from "@/shared/utils/int64";
import { SettingsConflict, SettingsOutdated } from "@/tables/components/SettingsConflict";
import {
  keepEditedSettings, openSettings, outdateSettings, refreshSettings, settingsBehind, settingsCurrent, settingsDirty, takeSavedSettings,
  type EditedSettings, type SettingsRules,
} from "@/tables/lib/editedSettings";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";

const RULES: CarryRuleKind[] = ["copy", "increment", "sticky", "today"];
const RULE_KEYS: Record<CarryRuleKind, string> = { copy: "carry-rule-copy", increment: "carry-rule-increment", sticky: "carry-rule-sticky", today: "carry-rule-today", clear: "carry-rule-clear" };
const THIS_DESTINATION = carryDestinationKey({ kind: "this" });
const NO_TRANSFERS: CarryTransfer[] = [];

function sourceOf(mapping: CarryRule | undefined): string | undefined {
  return mapping && "source" in mapping ? mapping.source : undefined;
}

function previewForm(source: FormStateShape, target: FormStateShape, destination: CarryDestination, mappings: CarryFields): FormStateShape {
  const next = cloneCarryForm(target);
  if (destination.kind === "this") {
    next.carry.effective = [];
    next.activeFilter = source.activeFilter;
  } else if (destination.kind === "child") {
    next.activeFilter = { freeQuery: "", lockedValues: { [destination.link_column]: source.id } };
  } else {
    next.activeFilter = null;
  }
  beginNewRow(next);
  applyCarryMappings(next, mappings, carrySourceValues(source, mappings));
  return next;
}

function transfersFor(carry: CarryRulesResponse, scope: CarryScope): CarryTransfer[] {
  return scope === "everyone" ? carry.rules.defaults : carry.effective;
}

function rulesFor(scope: CarryScope): SettingsRules<CarryRulesResponse, CarryTransfer[]> {
  return {
    revision: (carry) => carry.table_revision,
    draft: (carry) => transfersFor(carry, scope),
    same: (left, right) => carryRulesFingerprint(left) === carryRulesFingerprint(right),
  };
}

export function CarryEditor({ profile, table, tableRevision, onSaved, onCancel }: { profile: string; table: string; tableRevision?: Int64; onSaved: (writtenTableRevision: Int64 | null, expectedTableRevision: Int64) => void; onCancel: () => void }) {
  const auth = useAuth();
  const confirm = useConfirm();
  const [source, setSource] = useState<FormStateShape | null>(null);
  const [target, setTarget] = useState<FormStateShape | null>(null);
  const [destinationKey, setDestinationKey] = useState(THIS_DESTINATION);
  const [viewTable, setViewTable] = useState(table);
  const switchTo = useRef<{ destinationKey: string; scope: CarryScope } | null>(null);
  const [view, setView] = useState<EditedSettings<CarryRulesResponse, CarryTransfer[]> | null>(null);
  const [scope, setScope] = useState<CarryScope>("me");
  const rules = useMemo(() => rulesFor(scope), [scope]);
  const carry = view?.saved ?? null;
  const working = view?.draft ?? NO_TRANSFERS;
  const [changes, setChanges] = useState<CarryDefaultChange[]>([]);
  const [sourceField, setSourceField] = useState("");
  const [targetField, setTargetField] = useState("");
  const [rule, setRule] = useState<CarryRuleKind>("copy");
  const [mappingSource, setMappingSource] = useState(false);
  const [sourceQuery, setSourceQuery] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [recordId, setRecordId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [ruleOptions, setRuleOptions] = useState<Record<string, CarryRuleKind[]>>({});
  const editorRef = useRef<HTMLDivElement>(null);
  const suppressSourceClick = useRef(false);
  const dragCleanup = useRef<(() => void) | null>(null);
  const [draggedField, setDraggedField] = useState("");
  const [dropField, setDropField] = useState("");
  const sourceRequest = useRef(0);
  const targetRequest = useRef(0);
  const rulesRequest = useRef(0);
  const dirty = !!view && settingsDirty(rules, view);
  const current = !!view && settingsCurrent(view) && !reading;
  const guard = useDraftAction([profile, viewTable, source, carry, scope, working, loading, saving]);
  const destinations = useMemo(() => source ? carryDestinations(source) : [], [source]);
  const destination = destinations.find((item) => item.key === destinationKey);
  const mappings: CarryFields = destination ? carryFieldsFor(working, destination.destination) : {};
  const connectedSources = new Set(Object.values(mappings).map(sourceOf));
  const selectedSource = sourceOf(mappings[targetField]);
  const highlightedSource = draggedField || selectedSource || "";
  const highlightedTarget = selectedSource ? targetField : "";
  const preview = useMemo(() => {
    if (!source || !target || !destination) return { form: null, error: "" };
    try { return { form: previewForm(source, target, destination.destination, mappings), error: "" }; }
    catch (cause) { return { form: null, error: translateError(cause) }; }
  }, [source, target, destination, mappings]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSaving(false);
    setReading(false);
    setSource(null);
    setView(null);
    setError("");
    void (async () => {
      const remembered = rememberedCarryForm(auth.serverId, auth.userId, profile, viewTable);
      const { form: current, carry } = remembered
        ? { form: remembered, carry: await tablesApi.getCarryRules(profile, viewTable) }
        : await loadCarryForm(profile, viewTable, auth.timezone);
      if (cancelled) return;
      current.carry = { effective: carry.effective, defaults_changed: carry.defaults_changed };
      const switched = switchTo.current;
      switchTo.current = null;
      const initialScope = switched && (switched.scope === "me" || carry.can_edit_defaults)
        ? switched.scope : carry.can_edit_defaults ? "everyone" : "me";
      const initialDestination = switched && carryDestinations(current).some((item) => item.key === switched.destinationKey)
        ? switched.destinationKey : THIS_DESTINATION;
      setScope(initialScope);
      setView(openSettings(rulesFor(initialScope), carry));
      setSource(current);
      setDestinationKey(initialDestination);
      setRecordId(current.id);
    })().catch((cause) => { if (!cancelled) setError(translateError(cause)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; sourceRequest.current += 1; rulesRequest.current += 1; };
  }, [profile, viewTable, auth.serverId, auth.userId, auth.role, auth.timezone, reload]);

  useEffect(() => {
    setChanges([]);
    if (!carry?.defaults_changed) return;
    let cancelled = false;
    tablesApi.carryDefaultChanges(carry.rules)
      .then((changes) => { if (!cancelled) setChanges(changes); })
      .catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [carry]);

  useEffect(() => {
    const request = ++targetRequest.current;
    setTarget(null);
    setTargetField("");
    setSourceField("");
    setMappingSource(false);
    setRule("copy");
    if (!source || !destination) return;
    setError("");
    if (destination.destination.kind === "this") { setTarget(cloneCarryForm(source)); return; }
    void (async () => {
      const remembered = rememberedCarryForm(auth.serverId, auth.userId, profile, destination.table);
      const next = remembered ?? (await loadCarryForm(profile, destination.table, auth.timezone)).form;
      if (remembered) {
        const carry = await tablesApi.getCarryRules(profile, destination.table);
        next.carry = { effective: carry.effective, defaults_changed: carry.defaults_changed };
      }
      if (targetRequest.current === request) setTarget(next);
    })().catch((cause) => { if (targetRequest.current === request) setError(translateError(cause)); });
    return () => { targetRequest.current += 1; };
  }, [source, destinationKey, profile, auth.serverId, auth.userId, auth.timezone, reload]);

  useEffect(() => {
    setRuleOptions({});
    if (!target) return;
    let cancelled = false;
    const fieldTypes = Object.fromEntries(target.fields.flatMap((field) => field.fieldType && !field.childReference ? [[field.dataKey, field.fieldType]] : []));
    tablesApi.carryRuleOptions(fieldTypes)
      .then((options) => { if (!cancelled) setRuleOptions(options); })
      .catch((cause) => { if (!cancelled) setError(translateError(cause)); });
    return () => { cancelled = true; };
  }, [target]);

  const readRules = useCallback(async () => {
    const request = ++rulesRequest.current;
    setReading(true);
    try {
      const now = await tablesApi.getCarryRules(profile, viewTable);
      if (rulesRequest.current === request) setView((view) => view && refreshSettings(rules, view, now));
    } catch (cause) { if (rulesRequest.current === request) setError(translateError(cause)); }
    finally { if (rulesRequest.current === request) setReading(false); }
  }, [profile, viewTable, rules]);

  // A later revision only says that the table changed. Without edits everything is read again, fields included.
  // With edits only the rules are, and the person decides when somebody else changed the same ones.
  const behind = !!view && !!tableRevision && viewTable === table && settingsBehind(rules, view, tableRevision);
  useEffect(() => {
    if (!behind || saving) return;
    if (dirty) {
      setView((view) => view && outdateSettings(view));
      void readRules();
      return;
    }
    switchTo.current = { destinationKey, scope };
    setReload((value) => value + 1);
  }, [behind, tableRevision, saving]);

  useEffect(() => registerUnsavedDiscardHandler(() => {
    setView((view) => view && takeSavedSettings(rules, view));
  }), [rules]);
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
    const nextRule = rule === "increment" ? "increment" : "copy";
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
        ghost.classList.add("bg-background", "shadow-xl", "ring-2", "ring-ring");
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
      const { form: next } = await loadCarryForm(profile, viewTable, auth.timezone, recordId.trim());
      if (sourceRequest.current !== request) return;
      setSource(next);
      if (!carryDestinations(next).some((item) => item.key === destinationKey)) setDestinationKey(THIS_DESTINATION);
    } catch (cause) { if (sourceRequest.current === request) setError(translateError(cause)); }
    finally { if (sourceRequest.current === request) setLoading(false); }
  }

  function apply(key: string, nextRule: CarryRuleKind | null = rule, from = sourceField) {
    if (!source || !target || !destination) return;
    let next: CarryFields;
    if (nextRule === null) {
      next = { ...mappings };
      delete next[key];
    } else if (nextRule === "copy" || nextRule === "increment") {
      if (!from) { setError(tr("carry-select-source")); return; }
      next = { ...mappings, [key]: { rule: nextRule, source: from } };
    } else {
      next = { ...mappings, [key]: { rule: nextRule } };
    }
    try {
      previewForm(source, target, destination.destination, next);
      const transfers = working.filter((transfer) => carryDestinationKey(transfer.destination) !== destination.key);
      if (Object.keys(next).length > 0) transfers.push({ destination: destination.destination, fields: next });
      setView((view) => view && { ...view, draft: transfers });
      if (nextRule === null) {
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

  async function discardDraft(title: string) {
    return !dirty || await confirm({ title, description: tr("carry-discard"), destructive: true });
  }

  function clearSelection() {
    setMappingSource(false);
    setSourceField("");
    setTargetField("");
    setRule("copy");
  }

  async function changeScope(next: CarryScope) {
    if (!carry || next === scope || !await discardDraft(next === "everyone" ? tr("carry-scope-everyone") : tr("carry-scope-me"))) return;
    setScope(next);
    setView((view) => view && takeSavedSettings(rulesFor(next), view));
    clearSelection();
    setError("");
  }

  async function updateRules(update: { scope: CarryScope; transfers: CarryTransfer[] } | null) {
    // Only a save is based on a revision. Giving up the personal rules changes nothing of anybody else.
    if (!source || !carry || update && !current || saving || loading) return;
    const request = sourceRequest.current;
    setSaving(true);
    setError("");
    try {
      const ownerProfile = source.ownerProfile;
      const result = update
        ? await tablesApi.saveCarryRules(ownerProfile, viewTable, update.scope, update.transfers, carry.table_revision)
        : { carry: await tablesApi.resetMyCarryRules(ownerProfile, viewTable), written_table_revision: null };
      const { effective, defaults_changed } = result.carry;
      useCarryRulesUpdate.setState({ latest: { serverId: auth.serverId, userId: auth.userId, profile: ownerProfile, table: viewTable, carry: { effective, defaults_changed } } });
      useWorkspace.getState().bumpSchemaRevision();
      if (sourceRequest.current !== request) return;
      setView(openSettings(rules, result.carry));
      clearSelection();
      onSaved(viewTable === table ? result.written_table_revision : null, carry.table_revision);
    } catch (cause) {
      if (sourceRequest.current !== request) return;
      setError(translateError(cause));
      // The edits stay. Whoever saves them next has seen what is saved now.
      const code = grpcErrorCode(cause);
      if (code === ConnectionErrorCode.FailedPrecondition || code === ConnectionErrorCode.Aborted) {
        setView((view) => view && outdateSettings(view));
        void readRules();
      }
    }
    finally { if (sourceRequest.current === request) setSaving(false); }
  }

  const opposite: { table: string; destination: CarryDestination } | null = !destination || destination.destination.kind === "this" ? null
    : destination.destination.kind === "parent"
      ? { table: destination.table, destination: { kind: "child", table: viewTable, link_column: destination.destination.link_column } }
      : { table: destination.table, destination: { kind: "parent", link_column: destination.destination.link_column } };

  async function switchTable(next: string, nextDestination: CarryDestination | null) {
    if (next === viewTable || !await discardDraft(next)) return;
    switchTo.current = { destinationKey: nextDestination ? carryDestinationKey(nextDestination) : THIS_DESTINATION, scope };
    clearSelection();
    setViewTable(next);
  }

  function restoreDefaults(label: string) {
    if (!carry || !source || loading || saving) return;
    const warning = personalCarryReset(carry.rules, dirty, label, tr("carry-reset-personal", { table: viewTable }), tr("carry-reset-draft"));
    if (warning) void guard(warning, () => updateRules(null));
  }

  async function keepMine() {
    if (carry?.rules.mine && await discardDraft(tr("carry-keep-mine"))) {
      await updateRules({ scope: "me", transfers: carry.rules.mine.transfers });
    }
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

  const destinationLabel = (item: NonNullable<typeof destination>) => item.destination.kind === "this"
    ? tr("carry-same-table") : tr(item.destination.kind === "child" ? "carry-child-table" : "carry-link-table", { table: item.table, field: item.destination.link_column });
  const destinationGroups = [
    { label: null, items: destinations.filter((item) => item.destination.kind === "this") },
    { label: tr("carry-destination-parents"), items: destinations.filter((item) => item.destination.kind === "parent") },
    { label: tr("carry-destination-children"), items: destinations.filter((item) => item.destination.kind === "child") },
  ].filter((group) => group.items.length > 0);
  const changeDestinationLabel = (destination: CarryDestination) => {
    const item = destinations.find(({ key }) => key === carryDestinationKey(destination));
    if (item) return destinationLabel(item);
    if (destination.kind === "this") return tr("carry-same-table");
    return destination.kind === "child"
      ? tr("carry-child-table", { table: destination.table, field: destination.link_column })
      : tr("carry-parent-link", { field: destination.link_column });
  };
  const changeRuleLabel = (rule: CarryRule | null) => rule
    ? "source" in rule ? tr("carry-rule-with-source", { rule: tr(RULE_KEYS[rule.rule]), source: rule.source }) : tr(RULE_KEYS[rule.rule])
    : tr("carry-no-rule");
  const targetPreview = preview.form ?? target;
  const ruleExample = (value: CarryRuleKind) => tr(`carry-example-${value}`);
  const sourceRows = source ? carrySourceFields(source).map((field) => field.dataKey) : [];
  const sampleValue = (dataKey: string, offset = 0) => {
    const row = sourceRows.indexOf(dataKey) + 1;
    if (row === 0) return "";
    let letters = "";
    for (let rest = row; rest > 0; rest = Math.floor((rest - 1) / 26)) letters = String.fromCharCode(65 + (rest - 1) % 26) + letters;
    return `${letters}${row + offset}`;
  };
  const mappingExample = (mapping: CarryRule) => (mapping.rule === "copy" || mapping.rule === "increment") && mapping.source
    ? sampleValue(mapping.source, mapping.rule === "increment" ? 1 : 0) || ruleExample(mapping.rule)
    : ruleExample(mapping.rule);

  return (
    <div ref={editorRef} className="space-y-3" data-dirty={dirty ? "true" : undefined}>
      {carry && <div className="flex flex-wrap items-center gap-2">
        {carry.can_edit_defaults && <div role="group" aria-label={tr("settings-carry-rules")} className="flex gap-1">
          <Button size="sm" reserveBorder variant={scope === "everyone" ? "default" : "outline"} aria-pressed={scope === "everyone"} disabled={saving || loading || reading} onClick={() => void changeScope("everyone")}>{tr("carry-scope-everyone")}</Button>
          <Button size="sm" reserveBorder variant={scope === "me" ? "default" : "outline"} aria-pressed={scope === "me"} disabled={saving || loading || reading} onClick={() => void changeScope("me")}>{tr("carry-scope-me")}</Button>
        </div>}
        {carry.rules.mine && <>
          <span className="text-sm font-medium">{tr("carry-personal-active")}</span>
          <Button size="sm" variant="outline" disabled={saving || loading} onClick={() => void restoreDefaults(tr("carry-restore-defaults"))}>{tr("carry-restore-defaults")}</Button>
        </>}
      </div>}
      {carry?.defaults_changed && <section className="space-y-2 rounded border p-3">
        <h3 className="flex items-center gap-2 text-sm font-medium">{tr("carry-default-changes")}<Hint id="carry-default-changes-hint" /></h3>
        <ul className="space-y-1 text-sm">
          {changes.map((change) => (
            <li key={JSON.stringify([carryDestinationKey(change.destination), change.field])} className="break-words">
              <span className="font-medium">{changeDestinationLabel(change.destination)} · {change.field}</span>
              {" · "}{changeRuleLabel(change.kind === "added" ? null : change.kind === "changed" ? change.from : change.rule)}
              {" → "}{changeRuleLabel(change.kind === "removed" ? null : change.kind === "changed" ? change.to : change.rule)}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={saving || loading} onClick={() => void restoreDefaults(tr("carry-use-defaults"))}>{tr("carry-use-defaults")}</Button>
          <Button size="sm" variant="outline" disabled={saving || loading || !current} onClick={() => void keepMine()}>{tr("carry-keep-mine")}</Button>
        </div>
      </section>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <Label htmlFor="carry-destination" className="shrink-0">{tr("carry-destination")}</Label>
          <Select value={destinationKey} onValueChange={setDestinationKey} disabled={loading || saving}>
            <SelectTrigger id="carry-destination" className="h-8 w-72 max-w-full max-md:min-w-0"><SelectValue /></SelectTrigger>
            <SelectContent>{destinationGroups.map((group) => <SelectGroup key={group.label ?? THIS_DESTINATION}>
              {group.label && <SelectLabel>{group.label}</SelectLabel>}
              {group.items.map((item) => <SelectItem key={item.key} value={item.key}>{destinationLabel(item)}</SelectItem>)}
            </SelectGroup>)}</SelectContent>
          </Select>
          {opposite && <Button variant="outline" size="sm" disabled={loading || saving} onClick={() => void switchTable(opposite.table, opposite.destination)}>{tr("carry-opposite-direction", { from: opposite.table, to: viewTable })}</Button>}
          {viewTable !== table && <Button variant="outline" size="sm" disabled={loading || saving} onClick={() => void switchTable(table, null)}>{tr("carry-back-to", { table })}</Button>}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Label htmlFor="carry-record" className="shrink-0">{tr("carry-source-record")}</Label>
          <Input id="carry-record" value={recordId} onChange={(event) => setRecordId(event.target.value)} className="h-8 w-24" disabled={loading || saving} />
          <Button variant="outline" size="sm" onClick={() => void loadSourceRecord()} disabled={loading || saving || !recordId.trim()}>{tr("carry-load-record")}</Button>
        </div>
      </div>
      {(error || preview.error) && <ErrorAlert>{error || preview.error}</ErrorAlert>}
      {view?.outdated && <SettingsOutdated reading={reading} onRefresh={() => { setError(""); return readRules(); }} />}
      {view?.conflict && <SettingsConflict disabled={saving}
        differences={carryRuleDifferences(transfersFor(view.conflict, scope), working).map(({ destination, field, saved, edited }) => ({
          name: `${changeDestinationLabel(destination)} · ${field}`, saved: saved ? changeRuleLabel(saved) : "", edited: edited ? changeRuleLabel(edited) : "",
        }))}
        onTakeSaved={() => { setView((view) => view && takeSavedSettings(rules, view)); clearSelection(); setError(""); }}
        onKeepEdited={() => { setView((view) => view && keepEditedSettings(view)); setError(""); }} />}
      {(loading || (source && !target && !error)) ? <Skeleton className="h-64 w-full" /> : !source || !targetPreview ? (
        <RefreshButton disabled={saving} onRefresh={async () => {
          if (!dirty || await confirm({
            title: tr("common-refresh"),
            description: tr("carry-discard"),
            destructive: true,
          })) setReload((value) => value + 1);
        }} />
      ) : (
        <div className="layout-fields grid gap-3">
          <section className="min-w-0 rounded-md border" aria-labelledby="carry-source-heading" onKeyDown={navigateFields}>
            <div className="space-y-2 border-b p-3">
              <h3 id="carry-source-heading" className="font-medium">{tr("carry-source")} · {source.tableName}</h3>
              <Input value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("carry-search-source")} />
            </div>
            <div className="max-h-[55dvh] overflow-y-auto p-1">
              {carrySourceFields(source).filter((field) => field.displayName.toLocaleLowerCase().includes(sourceQuery.toLocaleLowerCase())).map((field) => (
                <button type="button" data-carry-field key={field.dataKey} aria-pressed={highlightedSource === field.dataKey} disabled={saving || loading} onPointerDown={(event) => beginMappingDrag(event, field.dataKey)} className={`flex w-full min-w-0 items-center gap-3 select-text rounded px-3 py-1.5 text-left text-sm transition-colors duration-100 hover:bg-muted ${draggedField === field.dataKey ? "opacity-50" : ""} ${highlightedSource === field.dataKey ? "bg-primary-surface text-primary-surface-foreground ring-2 ring-inset ring-primary" : connectedSources.has(field.dataKey) ? "bg-warning-surface text-warning-surface-foreground ring-1 ring-inset ring-warning" : ""}`} onClick={() => {
                  if (suppressSourceClick.current) { suppressSourceClick.current = false; return; }
                  setMappingSource(true);
                  setSourceField(field.dataKey);
                  setRule("copy");
                  setTargetField(Object.keys(mappings).find((key) => sourceOf(mappings[key]) === field.dataKey) ?? "");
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
                const mapping = Object.hasOwn(mappings, field.dataKey) ? mappings[field.dataKey] : undefined;
                const mappedSource = sourceOf(mapping);
                const allowedRules = Object.hasOwn(ruleOptions, field.dataKey) ? ruleOptions[field.dataKey] : [];
                // Where the value comes from, unless it is this same field of this same table.
                const sourceName = mappedSource && (destination?.destination.kind !== "this" || mappedSource !== field.dataKey)
                  ? source.fields.find((item) => item.dataKey === mappedSource)?.displayName ?? mappedSource : "";
                return <div key={field.dataKey} data-carry-drop={writable && !saving && !loading ? field.dataKey : undefined} className={`flex min-w-0 items-center gap-2 rounded border-b pr-3 transition-colors max-md:flex-wrap duration-100 last:border-b-0 ${!draggedField && highlightedTarget !== field.dataKey && !saving && !loading && (writable || mapping) ? "hover:bg-muted" : ""} ${dropField === field.dataKey ? "bg-primary-surface text-primary-surface-foreground ring-2 ring-inset ring-primary" : highlightedTarget === field.dataKey ? "bg-primary-surface text-primary-surface-foreground ring-2 ring-inset ring-primary" : mappedSource ? "bg-warning-surface text-warning-surface-foreground ring-1 ring-inset ring-warning" : ""}`}>
                  <button type="button" data-carry-field aria-pressed={highlightedTarget === field.dataKey} disabled={saving || loading || (!writable && !mapping)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-1.5 text-left text-sm disabled:opacity-50" onClick={() => {
                    setTargetField(field.dataKey);
                    setMappingSource(false);
                    setRule(mapping?.rule ?? "copy");
                    setSourceField(mappedSource ?? "");
                  }}>
                    <span className="flex w-32 shrink-0 flex-col">
                      <span className="truncate font-medium" title={`${field.displayName}${!writable ? ` · ${tr("carry-locked")}` : ""}`}>{field.displayName}{!writable && ` · ${tr("carry-locked")}`}</span>
                      {sourceName && <span className="truncate text-xs text-primary-text" title={`${sourceName} → ${field.displayName}`}>← {sourceName}</span>}
                    </span>
                    <span className="min-w-20 flex-1 truncate rounded border bg-background px-2 py-1 text-muted-foreground" title={mapping ? `${tr(RULE_KEYS[mapping.rule])} · ${ruleExample(mapping.rule)}` : tr("carry-example-unset")}>{formatFieldValue(targetPreview.values[index] ?? "", field.dataType) || (mapping ? mappingExample(mapping) : " ")}</span>
                  </button>
                  {mapping && (
                    <div className="flex shrink-0 items-center gap-2 max-md:w-full max-md:justify-end max-md:pb-1.5 max-md:pl-3">
                      <Select value={mapping?.rule ?? ""} onValueChange={(value) => {
                        setTargetField(field.dataKey);
                        const nextRule = value as CarryRuleKind;
                        const from = mappingSource ? sourceField : mappedSource ?? (destination?.destination.kind === "this" ? field.dataKey : sourceField);
                        setRule(nextRule);
                        setSourceField(from ?? "");
                        apply(field.dataKey, nextRule, from);
                      }} disabled={saving || loading}>
                        <SelectTrigger className="h-8 w-44 min-w-0" aria-label={`${field.displayName}: ${tr("carry-rule")}`}><SelectValue placeholder={tr("carry-no-rule")}>{mapping ? tr(RULE_KEYS[mapping.rule]) : tr("carry-no-rule")}</SelectValue></SelectTrigger>
                        <SelectContent>{RULES.filter((value) => writable && allowedRules.includes(value)).map((value) => <SelectItem key={value} value={value} textValue={tr(RULE_KEYS[value])}><span>{tr(RULE_KEYS[value])}</span><span className="ml-2 text-xs text-muted-foreground">{ruleExample(value)}</span></SelectItem>)}</SelectContent>
                      </Select>
                      <Button variant="ghost" size="icon-sm" disabled={saving || loading} onClick={() => apply(field.dataKey, null)} aria-label={`${field.displayName}: ${tr("carry-rule-remove")}`} title={tr("carry-rule-remove")}><X /></Button>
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
        <Button className="ml-auto" size="sm" onClick={() => void updateRules({ scope, transfers: working })} disabled={loading || saving || !carry || !current || !target || (!dirty && (scope === "everyone" || !!carry.rules.mine)) || !!preview.error}>{tr("carry-save-rules")}</Button>
        <Button variant="outline" size="sm" disabled={saving} onClick={() => {
          void (async () => {
            if (dirty && !await confirm({
              title: tr("common-cancel"),
              description: tr("carry-discard"),
              destructive: true,
            })) return;
          setView((view) => view && takeSavedSettings(rules, view));
          clearSelection();
          setError("");
          onCancel();
          })();
        }}>{tr("common-cancel")}</Button>
      </div>
    </div>
  );
}
