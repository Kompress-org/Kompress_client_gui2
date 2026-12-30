import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAuth } from "@/auth/store";
import { translate as tr, useTranslation } from "@/i18n";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { hasManualValue } from "../lib/computedScripts";
import { normalizeRecordId } from "../lib/openExactRecord";
import { normalizeLinkStatus } from "../lib/linkedRowInfo";
import type { MapForm, MapMemory } from "./entry";
import type { MapCamera } from "./canvasTypes";
import { MapDialog } from "./MapDialog";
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
  form: MapForm | null;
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
function currentRow(form: MapForm): RecordData {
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

type View = { selected: string | null; onSelect: (id: string | null) => void; formulas: boolean };
type CameraMemory = { camera: MapCamera | null };

function useMapSession(profile: string, metadataProfile: string, schemaRevision?: number) {
  const workspace = useWorkspaceSession();
  const role = useAuth(state => state.role);
  const permissions = useAuth(state => state.permissions);
  return useMemo(() => new MapSession(mapData), [workspace, role, permissions, profile, metadataProfile, schemaRevision]);
}

function MapContent({ scope, selected, onSelect, memory, formulas, session }: View & {
  scope: Scope; memory: CameraMemory; session: MapSession;
}) {
  const { language } = useTranslation();
  const dateOrder = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [plan, setPlan] = useState(initialPlan);
  const [view, setView] = useState<{
    scope: Scope; session: MapSession; data?: Snapshot; partial?: boolean; error?: string;
  }>();
  const [loading, setLoading] = useState(true);
  const rememberCamera = useCallback((camera: MapCamera) => { memory.camera = camera; }, [memory]);
  useEffect(() => {
    const request = new AbortController();
    setLoading(true);
    session.load(scope, plan, request.signal, data => {
      if (!request.signal.aborted) setView({ scope, session, data, partial: true });
    }).then(data => {
      if (!request.signal.aborted) { setView({ scope, session, data }); setLoading(false); }
    }, error => {
      if (!request.signal.aborted) { setView({ scope, session, error: mapReadFailure(error) }); setLoading(false); }
    });
    return () => request.abort();
  }, [scope, session, plan, language]);
  const current = view?.scope === scope && view.session === session ? view : undefined;
  const snapshot = current?.data;
  const graph = useMemo(() => snapshot && displayGraph(snapshot.graph, snapshot.types, formulas, snapshot.labels, snapshot.expected),
    [snapshot, formulas, dateOrder]);
  function expand(id: string) {
    if (loading && !current?.partial) return;
    const action = snapshot?.actions.get(id);
    if (action) setPlan(current => updatePlan(current, action.path, { expanded: !action.expanded }));
  }
  function page(id: string, direction: -1 | 1) {
    if (loading && !current?.partial) return;
    const step = snapshot?.pageSizes.get(id);
    const node = graph?.nodes.find(n => n.id === id);
    if (!node || !step || (direction > 0 ? !node.hasNext : !node.offset)) return;
    const cursor = snapshot?.cursors.get(id);
    if (selected && (selected.startsWith(id + "/") || selected.startsWith(id + ":"))) onSelect(null);
    setPlan(current => updatePlan(current, id, {
      offset: (node.offset ?? 0) + direction * step,
      cursor: cursor && {
        direction: direction > 0 ? "next" : "previous",
        id: direction > 0 ? cursor.last : cursor.first,
        linkColumn: cursor.linkColumn,
      },
    }));
  }
  if (current?.error) {
    return <div role="alert" className="flex items-center justify-center gap-2">
      {current.error}
      <Button variant="outline" onClick={() => setPlan(initialPlan())}>{tr("record-map-retry")}</Button>
    </div>;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col" aria-busy={loading}>
      {snapshot?.limited && <div role="status" className="px-3 text-xs text-warning-text">{tr("record-map-limit")}</div>}
      {snapshot?.indexed && <div className="px-3 text-xs text-muted-foreground">{tr("record-map-indexed")}</div>}
      {loading && <span role="status" className="absolute left-3 bottom-3 z-10 rounded bg-background px-2 text-sm">{tr("app-loading")}</span>}
      {graph && <RecordMapCanvas graph={graph} camera={memory.camera} selected={selected} partial={current?.partial}
        onCameraChange={rememberCamera} onSelect={onSelect} onOpen={expand} onPage={page} />}
    </div>
  );
}

/** A table search provides only schema identity. It never needs a record buffer or a draft. */
export function DefinitionGraph({ profile, metadataProfile, table, ...view }: View & Pick<Props, "profile" | "metadataProfile" | "table">) {
  const memory = useRef<CameraMemory>({ camera: null });
  const session = useMapSession(profile, metadataProfile);
  const scope = useMemo<Scope>(() => ({
    profile, metadataProfile, table, id: "", values: false, pageSize: MAP_PAGE_SIZE, columnLimit: MAP_MAX_FIELDS,
  }), [profile, metadataProfile, table]);
  return <MapContent scope={scope} session={session} memory={memory.current} {...view} />;
}

export default function RecordMap({
  profile, metadataProfile, table, memory, id, version, form, gridDirty, focus, revision, schemaRevision,
  onPrevious, onNext, onClose, returnTo,
}: Props) {
  const [values, setValues] = useState(memory.values ?? true);
  const [formulas, setFormulas] = useState(memory.formulas ?? !!focus);
  const [rootSelection, setRootSelection] = useState(focus ? fieldId(ROOT, focus) : null);
  const rootField = rootSelection?.startsWith(ROOT + ":") ? decodeURIComponent(rootSelection.slice(ROOT.length + 1)) : undefined;
  const canShowValues = !gridDirty && (!!form || !!id);
  const visible = values && canShowValues;
  const context = JSON.stringify([visible, id, version, visible && form?.rowRevision, revision, schemaRevision]);
  const [selection, setSelection] = useState({ context, row: rootSelection, initialFocus: rootField });
  const selected = selection.context === context ? selection.row : rootSelection;
  if (selection.context !== context) setSelection({ context, row: rootSelection, initialFocus: rootField });
  const initialFocus = selection.initialFocus;
  const session = useMapSession(profile, metadataProfile, schemaRevision);
  // Keep the viewport through switch changes, but start each new record on its own field.
  const viewport = useMemo<CameraMemory>(() => ({ camera: null }), [profile, table, id, version]);
  const record = visible ? form : null;
  const scope = useMemo<Scope>(() => ({
    profile, table, metadataProfile, id: visible ? id : "", version: visible ? version : undefined,
    focus: initialFocus, values: visible, root: record ? currentRow(record) : undefined,
    suspended: record?.lookupsSuspended, draft: !!record?.hasUnsavedChanges || (!!record && !record.id),
    pageSize: MAP_PAGE_SIZE, columnLimit: MAP_MAX_FIELDS,
  }), [profile, table, metadataProfile, id, version, visible, record, initialFocus, revision, schemaRevision]);
  function select(row: string | null) {
    setSelection({ context, row, initialFocus });
    if (row === null || row.startsWith(ROOT + ":")) setRootSelection(row);
  }
  function showValues(next: boolean) {
    memory.values = next;
    setValues(next);
  }
  function showFormulas(next: boolean) {
    memory.formulas = next;
    setFormulas(next);
  }
  const canNavigate = !!(onPrevious || onNext);
  const navigation = (canNavigate || (visible && !!id)) && (
    <div className="flex items-center gap-1 text-xs tabular-nums">
      {canNavigate && <Button size="icon-sm" variant="ghost" disabled={!onPrevious} onClick={onPrevious}
        aria-label={tr("record-command-previous")}><ChevronLeft /></Button>}
      {visible && id && <span>#{id}</span>}
      {canNavigate && <Button size="icon-sm" variant="ghost" disabled={!onNext} onClick={onNext}
        aria-label={tr("record-command-next")}><ChevronRight /></Button>}
    </div>
  );
  const hint = gridDirty ? tr("record-map-grid-draft") : !canShowValues ? tr("record-map-no-record")
    : visible && version ? tr("record-map-history") : visible && scope.draft ? tr("record-map-draft") : undefined;
  return (
    <MapDialog table={table} navigation={navigation} hint={hint} returnTo={returnTo} onClose={onClose}
      onClear={selected && !gridDirty ? () => select(null) : undefined}
      values={visible} onValues={canShowValues ? showValues : undefined}
      formulas={formulas} onFormulas={gridDirty ? undefined : showFormulas}>
      {!gridDirty && <MapContent key={context} session={session} scope={scope} memory={viewport}
        selected={selected} onSelect={select} formulas={formulas} />}
    </MapDialog>
  );
}
