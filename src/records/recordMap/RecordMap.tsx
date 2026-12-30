import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { translate as tr, useTranslation } from "@/i18n";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/dialog";
import { hasManualValue } from "../lib/computedScripts";
import { normalizeRecordId } from "../lib/openExactRecord";
import { normalizeLinkStatus } from "../lib/linkedRowInfo";
import type { FormStateShape } from "../lib/state";
import type { MapMemory } from "./entry";
import type { MapCamera } from "./canvasTypes";
import { RecordMapCanvas } from "./RecordMapCanvas";
import { displayGraph, fieldId, ROOT, type RecordData } from "./model";
import { initialPlan, mapReadFailure, updatePlan, type Scope, type Snapshot } from "./readGraph";
import { MAP_MAX_FIELDS, MAP_PAGE_SIZE, mapData } from "./data";
import { MapSession } from "./session";

type Props = {
  profile: string;
  metadataProfile: string;
  table: string;
  memory: MapMemory;
  id: string;
  version?: string;
  form: FormStateShape | null;
  gridDirty: boolean;
  focus?: string;
  revision: number;
  schemaRevision: number;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
  returnTo: HTMLElement | null;
};

/** Reuse the open form, including unsaved edits. A changed link cannot inherit the old row's pin. */
function currentRow(form: FormStateShape): RecordData {
  const row: RecordData = {
    id: form.id, revision: form.rowRevision, data: Object.create(null), links: Object.create(null), overrides: [],
    expected: Object.create(null),
  };
  form.fields.forEach((field, index) => {
    const key = field.dataKey;
    if (field.dataType.toLowerCase().includes("password") || field.fieldType?.toLowerCase().includes("password")) return;
    row.data[key] = form.values[index] ?? "";
    const override = form.valueOverrides?.[key];
    if (hasManualValue(override)) {
      row.overrides.push(key);
      const expected = override?.liveExpected ?? override?.expected;
      if (expected !== undefined) row.expected![key] = expected;
    }
    if (!field.isLink) return;
    const saved = form.resolvedLinks?.[key];
    const id = normalizeRecordId(row.data[key]);
    if (!id) return;
    if (saved && normalizeRecordId(saved.id) === id) {
      const status = normalizeLinkStatus(saved.status);
      row.links[key] = {
        id, version: normalizeRecordId(saved.saved?.version) ?? undefined,
        blocked: status !== "current" && status !== "superseded",
      };
    } else if (form.hydratedLinkData?.[key]?.id === id) row.links[key] = { id };
  });
  return row;
}

function MapContent({ scope, selected, onSelect, memory, formulas, session }: {
  scope: Scope; selected: string | null; onSelect: (id: string | null) => void; memory: MapMemory;
  formulas: boolean; session: MapSession;
}) {
  const { language } = useTranslation();
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [plan, setPlan] = useState(initialPlan);
  const [view, setView] = useState<{ scope: Scope; data?: Snapshot; error?: string }>();
  const [loading, setLoading] = useState(true);
  const rememberCamera = useCallback((camera: MapCamera) => { memory.camera = camera; }, [memory]);
  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    session.load(scope, plan, request.signal).then(data => {
      if (!request.signal.aborted) { setView({ scope, data }); setLoading(false); }
    }, error => {
      if (!request.signal.aborted) { setView({ scope, error: mapReadFailure(error) }); setLoading(false); }
    });
    return () => request.abort();
  }, [scope, session, plan, language]);
  const snapshot = view?.scope === scope ? view.data : undefined;
  const graph = useMemo(() => snapshot && displayGraph(snapshot.graph, snapshot.types, formulas, snapshot.labels, snapshot.expected),
    [snapshot, formulas, dateOrder]);
  function expand(id: string) {
    if (loading) return;
    const action = snapshot?.actions.get(id);
    if (action) setPlan(current => updatePlan(current, action.path, { expanded: !action.expanded }));
  }
  function page(id: string, direction: -1 | 1) {
    if (loading) return;
    const step = snapshot?.pageSizes.get(id);
    const node = graph?.nodes.find(n => n.id === id);
    if (!node || !step || (direction > 0 ? !node.hasNext : !node.offset)) return;
    const cursor = snapshot?.cursors.get(id);
    if (selected && (selected.startsWith(id + "/") || selected.startsWith(id + ":"))) onSelect(null);
    setPlan(current => updatePlan(current, id, { offset: (node.offset ?? 0) + direction * step,
      cursor: cursor && (direction > 0 ? { direction: "next", id: cursor.last } : { direction: "previous", id: cursor.first }) }));
  }
  if (view?.scope === scope && view.error) {
    return <div role="alert" className="flex items-center justify-center gap-2">
      {view.error}
      <Button variant="outline" onClick={() => setPlan(initialPlan())}>{tr("record-map-retry")}</Button>
    </div>;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-busy={loading}>
      {snapshot?.limited && <div role="status" className="px-3 text-xs text-warning-text">{tr("record-map-limit")}</div>}
      {snapshot?.indexed && <div className="px-3 text-xs text-muted-foreground">{tr("record-map-indexed")}</div>}
      {loading && <span role="status" className="absolute left-3 top-14 z-10 rounded bg-background px-2 text-sm">{tr("app-loading")}</span>}
      {graph && <RecordMapCanvas graph={graph} camera={memory.camera} selected={selected}
        onCameraChange={rememberCamera} onSelect={onSelect} onOpen={expand} onPage={page} />}
    </div>
  );
}

export default function RecordMap({
  profile, metadataProfile, table, memory, id, version, form, gridDirty, focus, revision, schemaRevision,
  onPrevious, onNext, onClose, returnTo,
}: Props) {
  const [values, setValues] = useState(memory.values ?? !!id);
  const [formulas, setFormulas] = useState(memory.formulas ?? !!focus);
  const [rootSelection, setRootSelection] = useState(focus ? fieldId(ROOT, focus) : memory.selected ?? null);
  const rootField = rootSelection?.startsWith(ROOT + ":") ? decodeURIComponent(rootSelection.slice(ROOT.length + 1)) : undefined;
  const canShowValues = !!form || (!!id && !gridDirty);
  const visible = values && canShowValues;
  const context = JSON.stringify([visible, visible && id, visible && version, visible && form?.rowRevision, revision, schemaRevision]);
  const [selection, setSelection] = useState({ context, row: rootSelection, initialFocus: rootField });
  const selected = selection.context === context ? selection.row : rootSelection;
  if (selection.context !== context) setSelection({ context, row: rootSelection, initialFocus: rootField });
  const initialFocus = selection.initialFocus;
  const session = useMemo(() => new MapSession(mapData), [schemaRevision]);
  const record = visible ? form : null;
  const scope = useMemo<Scope>(() => ({
    profile, table, metadataProfile, id: visible ? id : "", version: visible ? version : undefined,
    focus: initialFocus, values: visible, root: record ? currentRow(record) : undefined,
    suspended: record?.lookupsSuspended, draft: !!record?.hasUnsavedChanges || (!!record && !record.id),
    pageSize: MAP_PAGE_SIZE, columnLimit: MAP_MAX_FIELDS,
  }), [profile, table, metadataProfile, id, version, visible, record, initialFocus, revision, schemaRevision]);
  const savedFocus = useRef(returnTo);
  function select(row: string | null) {
    setSelection({ context, row, initialFocus });
    if (row === null || row.startsWith(ROOT + ":")) {
      setRootSelection(row);
      memory.selected = row;
    }
  }
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={undefined}
        onEscapeKeyDown={event => {
          if (selected) { event.preventDefault(); select(null); }
        }}
        onCloseAutoFocus={event => {
          if (savedFocus.current?.isConnected) { event.preventDefault(); savedFocus.current.focus({ preventScroll: true }); }
        }}
        className="flex h-[var(--visual-viewport-height,100dvh)] max-h-none max-w-none flex-col gap-1 overflow-hidden rounded-none bg-background p-0 sm:max-w-none">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b py-2 pl-3 pr-12">
          <DialogTitle className="min-w-0 truncate text-sm">{tr("record-map-title")} · {table}</DialogTitle>
          {(onPrevious || onNext || id) && <div className="flex items-center gap-1 text-xs tabular-nums">
            {form && !version && <Button size="icon-sm" variant="ghost" disabled={!onPrevious} onClick={onPrevious}
              aria-label={tr("record-command-previous")}><ChevronLeft /></Button>}
            {visible && id && <span>#{id}</span>}
            {form && !version && <Button size="icon-sm" variant="ghost" disabled={!onNext} onClick={onNext}
              aria-label={tr("record-command-next")}><ChevronRight /></Button>}
          </div>}
          <label className="flex items-center gap-2 py-1 text-sm">{tr("record-map-values")}
            <Switch checked={visible} disabled={!canShowValues} onCheckedChange={next => { memory.values = next; setValues(next); }} />
          </label>
          <label className="flex items-center gap-2 py-1 text-sm">{tr("record-map-formulas")}
            <Switch checked={formulas} onCheckedChange={next => { memory.formulas = next; setFormulas(next); }} />
          </label>
        </div>
        {(gridDirty || (visible && (version || scope.draft))) && (
          <p className="px-3 text-xs text-muted-foreground">{gridDirty ? tr("record-map-grid-draft")
            : version ? tr("record-map-history") : tr("record-map-draft")}</p>
        )}
        <MapContent key={context} session={session} scope={scope} memory={memory} selected={selected} onSelect={select} formulas={formulas} />
      </DialogContent>
    </Dialog>
  );
}
