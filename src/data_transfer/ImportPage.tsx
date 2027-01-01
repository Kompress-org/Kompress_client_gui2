import { PageLayout } from "@/shared/layout/PageLayout";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { mappingStyles } from "@/shared/utils/mappingStyles";
import { Fragment, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { CheckCircle2, ChevronRight, Download, FileInput, Upload, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { dataTransferApi, type ImportDateFormat, type ImportDestinationColumn, type ImportLinkMatch, type ImportMapping, type ImportProgress, type ImportRowReference, type ImportRowOrder, type ImportSourceColumn } from "@/data_transfer/api";
import { ImportNotice } from "@/modules/connect_tables/import_notice/ImportNotice";
import { validationApi } from "@/validation/api";
import { recordsApi } from "@/records/api";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { translate as tr, translateError, translateSystemMessage } from "@/i18n";
import { permitsTable } from "@/auth/authz";
import { TableKindFilter } from "@/tables/table_kind_filter/TableKindFilter";
import { isTableKindVisible, tableKindOf, useTableKindFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import type { ManagedTableKind } from "@/shared/utils/protocolEnums";
import { allowedFieldValues } from "@/records/lib/fieldChoices";
import type { FieldValidation } from "@/records/lib/validation";
import { navigationBoundsFromResponse } from "@/records/lib/openExactRecord";
import { workspaceSharedProfile, workspaceTableName, type WorkspaceSession } from "@/workspace/workspaceCache";
import { useAuth } from "@/auth/store";
import { canOpenRecord, openInProfile, switchRecordProfile } from "@/workspace/profile_switch/profileSwitch";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { requestConfirm, type ConfirmRequest } from "@/shared/utils/confirmService";
import { confirmDates } from "@/records/outsidePeriod/confirmDates";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { importContractChange, importNeedsWarning, replacesCustomMapping, resetsImportOptions } from "./importSafety";
import { useImportDraftField, useImportDrafts } from "@/data_transfer/importDrafts";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import { Progress } from "@/shared/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Textarea } from "@/shared/ui/textarea";
import { MessageDialog } from "@/shared/layout/MessageDialog";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Hint } from "@/shared/ui/hint";

type Scope = { name: string; label: string; global: boolean; tables: string[]; kinds: Partial<Record<string, ManagedTableKind>> };
type MappingState = Record<string, number | null>;
type LinkMatchState = Record<string, ImportLinkMatch>;
type ImportColumnBehavior = { company_source_options?: { value: string }[]; option_value_aliases?: { value: string }[] };

function invalidateImportedRecords(session: WorkspaceSession, { profileName, tableName }: ImportProgress) {
  session.recordCount(profileName, tableName).invalidate();
  useWorkspace.getState().bumpRecordDataRevision();
}

const DATE_FORMATS: Array<{ value: ImportDateFormat; key: string }> = [
  { value: "yy-mm-dd", key: "import-date-format-yy-mm-dd" },
  { value: "dd-mm-yy", key: "import-date-format-dd-mm-yy" },
  { value: "yyyy-mm-dd", key: "import-date-format-yyyy-mm-dd" },
  { value: "dd-mm-yyyy", key: "import-date-format-dd-mm-yyyy" },
];

const sourceLabel = (source: ImportSourceColumn) => source.name.trim()
  ? tr("import-source-option", { name: source.name, position: source.position })
  : tr("import-source-unnamed", { position: source.position });
const duration = (seconds: number | null) => seconds == null ? tr("import-progress-unknown-yet")
  : seconds < 60 ? tr("import-progress-seconds", { seconds })
  : tr("import-progress-minutes", { minutes: Math.floor(seconds / 60), seconds: seconds % 60 });
const mappingPayload = (destinations: ImportDestinationColumn[], mapping: MappingState, linkMatches: LinkMatchState, defaults: Record<string, string>): ImportMapping[] => destinations.map((destination) => ({
  destinationKey: destination.key,
  sourcePosition: mapping[destination.key] ?? null,
  defaultValue: defaults[destination.key] || null,
  linkMatch: destination.moduleReference ? linkMatches[destination.key] ?? { kind: "key" }
    : destination.link ? linkMatches[destination.key] ?? { kind: "id" } : null,
}));
const comparableColumnName = (value: string) => value.trim().normalize("NFKC").toLowerCase();

function mapSourcesByNameThenPosition(destinations: ImportDestinationColumn[], sources: ImportSourceColumn[], fillRemaining = true): MappingState {
  const mapping: MappingState = Object.fromEntries(destinations.map((destination) => [destination.key, null]));
  const used = new Set<number>();
  for (const destination of destinations) {
    const name = comparableColumnName(destination.name);
    const matches = sources.filter((source) => !used.has(source.position) && comparableColumnName(source.name) === name);
    if (matches.length === 1) {
      mapping[destination.key] = matches[0].position;
      used.add(matches[0].position);
    }
  }
  if (fillRemaining) {
    const remainingSources = sources.filter((source) => !used.has(source.position));
    const remainingDestinations = destinations.filter((destination) => mapping[destination.key] == null);
    remainingSources.slice(0, remainingDestinations.length).forEach((source, index) => {
      mapping[remainingDestinations[index].key] = source.position;
    });
  }
  return mapping;
}

export default function ImportPage() {
  const navigate = useNavigate();
  const auth = useAuth();
  const workspace = useWorkspace();
  const session = useWorkspaceSession();
  // One import runs at a time, whichever profile the person looks at meanwhile.
  const jobScope = JSON.stringify([auth.serverId, auth.userId]);
  // What was prepared waits in its profile. It never moves to a table of another one and is never lost by switching.
  const draftScope = JSON.stringify([auth.serverId, auth.userId, workspace.selectedProfile]);
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [profile, setProfile] = useImportDraftField(draftScope, "profile");
  const [table, setTable] = useImportDraftField(draftScope, "table");
  const [csvData, setCsvData] = useImportDraftField(draftScope, "csvData");
  const [fileName, setFileName] = useImportDraftField(draftScope, "fileName");
  const [dateFormat, setDateFormat] = useImportDraftField(draftScope, "dateFormat");
  const [rowOrder, setRowOrder] = useImportDraftField(draftScope, "rowOrder");
  const [inspection, setInspection] = useImportDraftField(draftScope, "inspection");
  const [contractChange, setContractChange] = useImportDraftField(draftScope, "contractChange");
  const [mapping, setMapping] = useImportDraftField(draftScope, "mapping");
  const [expandedDestinations, setExpandedDestinations] = useImportDraftField(draftScope, "expandedDestinations");
  const [defaults, setDefaults] = useImportDraftField(draftScope, "defaults");
  const [defaultChoices, setDefaultChoices] = useImportDraftField(draftScope, "defaultChoices");
  const [linkMatches, setLinkMatches] = useImportDraftField(draftScope, "linkMatches");
  const [selectedSources, setSelectedSources] = useImportDraftField(draftScope, "selectedSources");
  const [selectionAnchor, setSelectionAnchor] = useImportDraftField(draftScope, "selectionAnchor");
  const [preview, setPreview] = useImportDraftField(draftScope, "preview");
  const [progress, setProgress] = useImportDraftField(jobScope, "progress");
  const [progressOpen, setProgressOpen] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);
  // Which error the dialog shows: one raised by the page, or a failed import.
  const [errorDialog, setErrorDialog] = useState<"page" | "import" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [csvOpen, setCsvOpen] = useImportDraftField(draftScope, "csvOpen");
  const [preparedCsvOpen, setPreparedCsvOpen] = useImportDraftField(draftScope, "preparedCsvOpen");
  const catalogueRequest = useRef(0);
  const inspectionRequest = useRef(0);
  const previewRequest = useRef(0);
  const scope = scopes.find((scope) => scope.name === profile);
  const hiddenKinds = useTableKindFilter((state) => state.hidden);
  const tables = (scope?.tables ?? []).filter((name) => name === table || isTableKindVisible(scope?.kinds[name], !!scope?.global, hiddenKinds));
  const sources = inspection?.sources ?? [];
  const destinations = inspection?.destinations ?? [];
  const suggested = useMemo(() => mapSourcesByNameThenPosition(destinations, sources, false), [inspection]);
  const guard = useDraftAction([session, draftScope, profile, table, inspection, csvData, dateFormat, rowOrder, mapping, defaults, linkMatches, preview, progress?.status]);
  const editedMapping = replacesCustomMapping(suggested, mapping, suggested) || resetsImportOptions(destinations, defaults, linkMatches);
  const editedPreparation = editedMapping || rowOrder.kind !== "file";

  function replacePreparation(warn: boolean, action: () => void | Promise<void>, label = "import-replace-mapping") {
    if (progress?.status === "running") return;
    return guard(warn ? {
      title: tr("import-confirm-replace", { table: table || tr("import-csv-data") }),
      description: label === "import-replace-file" ? tr("import-replace-file-warning") : tr("import-replace-mapping-warning"),
      destructive: true, confirmLabel: tr(label),
    } : null, action);
  }

  const verificationDestinations = useMemo(() => destinations.filter((destination) => destination.verification), [destinations]);
  const usedSources = useMemo(() => new Map(Object.entries(mapping).filter((entry): entry is [string, number] => entry[1] != null).map(([key, position]) => [position, destinations.find((destination) => destination.key === key)?.name ?? ""])), [destinations, mapping]);
  const orderedSelectedSources = useMemo(() => sources.filter((source) => selectedSources.has(source.position)).map((source) => source.position), [selectedSources, sources]);
  const selectedSourceOrder = useMemo(() => new Map(orderedSelectedSources.map((position, index) => [position, index + 1])), [orderedSelectedSources]);

  const showError = (cause: unknown) => { setError(translateError(cause)); setErrorDialog("page"); };
  /** The mapping stays on screen, but it belongs to a table that is no longer there in that form. */
  const showImportError = (cause: unknown) => {
    const change = importContractChange(cause);
    if (!change) { showError(cause); return; }
    setContractChange(change);
    setPreview(null);
  };

  useEffect(() => () => {
    inspectionRequest.current += 1;
    previewRequest.current += 1;
    setError("");
  }, [session, draftScope]);

  const shownDraft = useRef({ jobScope, draftScope });
  useEffect(() => {
    const before = shownDraft.current;
    shownDraft.current = { jobScope, draftScope };
    if (before.jobScope === jobScope && before.draftScope !== draftScope) useImportDrafts.getState().takeFile(before.draftScope, draftScope);
  }, [jobScope, draftScope]);

  useEffect(() => {
    if (!session) return;
    const request = ++catalogueRequest.current;
    const isCurrent = () => request === catalogueRequest.current && session.isCurrent();
    setBusy(true);
    Promise.all([session.profileTree.fetch(), session.tableCatalog(undefined).fetch()]).then(([tree, globalCatalog]) => {
      if (!isCurrent()) return;
      const shared = workspaceSharedProfile(tree);
      const byScope = new Map<string, Scope>();
      const add = (scopeName: string, label: string, candidate: string, kind?: ManagedTableKind) => {
        if (!candidate || !inActiveProfile(scopeName, workspace.selectedProfile) || !permitsTable(auth.permissions, scopeName, candidate, "import")) return;
        const scope: Scope = byScope.get(scopeName) ?? { name: scopeName, label, global: scopeName === shared, tables: [], kinds: {} };
        if (!scope.tables.includes(candidate)) scope.tables.push(candidate);
        if (kind !== undefined) scope.kinds[candidate] = kind;
        byScope.set(scopeName, scope);
      };
      for (const candidate of globalCatalog) if (candidate?.global) add(shared, tr("admin-global-label"), workspaceTableName(candidate), tableKindOf(candidate));
      for (const candidateProfile of tree?.profiles ?? []) {
        const name = String(candidateProfile?.name ?? "");
        for (const candidate of candidateProfile?.tables ?? []) if (!candidate?.global) add(name, name, workspaceTableName(candidate), tableKindOf(candidate));
      }
      for (const permission of auth.permissions) {
        if (permission.action !== "import" || !permission.object.startsWith("data:")) continue;
        const [scopeName, candidate] = permission.object.slice(5).split("/");
        if (!scopeName || !candidate || scopeName.includes("*") || candidate.includes("*")) continue;
        add(scopeName, scopeName === shared ? tr("admin-global-label") : scopeName, candidate);
      }
      const next = [...byScope.values()].map((scope) => ({ ...scope, tables: scope.tables.sort() }));
      setScopes(next);
      const preferred = workspace.selectedProfileForTable || workspace.selectedProfile;
      setProfile((current) => current || (next.some((scope) => scope.name === preferred) ? preferred : ""));
    }).catch((cause) => { if (isCurrent()) showError(cause); }).finally(() => { if (isCurrent()) setBusy(false); });
    return () => { catalogueRequest.current += 1; };
  }, [session, auth.permissions, workspace.selectedProfile, workspace.selectedProfileForTable, draftScope]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    const progressAtRequest = useImportDrafts.getState().drafts[jobScope]?.progress;
    void dataTransferApi.getCurrentImportProgress().then((current) => {
      if (!active || !session.isCurrent() || !current) return;
      const previous = useImportDrafts.getState().drafts[jobScope]?.progress;
      if (previous !== progressAtRequest && previous?.id !== current.id) return;
      if (previous?.id === current.id && previous.status !== "running" && current.status === "running") return;
      setProgress(current);
      setProgressOpen(current.status === "running");
      setSuccessOpen(current.status === "succeeded");
      if (current.status === "succeeded" && previous?.id === current.id && previous.status === "running") {
        invalidateImportedRecords(session, current);
        clearImportedData();
      }
      if (current.status === "failed") setErrorDialog("import");
      if (current.status !== "running") void dataTransferApi.dismissImport(current.id).catch(() => {});
    }).catch(() => {});
    return () => { active = false; };
  }, [session, jobScope]);
  useEffect(() => {
    if (!session || !progress || progress.status !== "running") return;
    let cancelled = false;
    let pending = false;
    const isCurrent = () => {
      const current = useImportDrafts.getState().drafts[jobScope]?.progress;
      return !cancelled && session.isCurrent() && current?.id === progress.id && current.status === "running";
    };
    const timer = window.setInterval(() => { if (pending) return; pending = true; void dataTransferApi.getImportProgress(progress.id).then((next) => {
      if (!isCurrent()) return;
      setProgress(next);
      if (next.status === "failed") setErrorDialog("import");
      if (next.status !== "running") void dataTransferApi.dismissImport(next.id).catch(() => {});
      if (next.status === "succeeded") {
        invalidateImportedRecords(session, next);
        clearImportedData();
        setSuccessOpen(true);
      }
    }).catch((cause) => {
      if (!isCurrent()) return;
      const message = translateError(cause);
      setProgress((current) => current ? {
        ...current, status: "failed",
        problem: { title: message, emptyInputs: [], column: null, received: null, database: null, help: null, databaseRow: null, databaseSource: null, script: "", scriptInputs: [] },
        csvRow: null, failedData: [],
      } : null);
      setErrorDialog("import");
    }).finally(() => { pending = false; }); }, 1000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [session, progress?.id, progress?.status, jobScope]);

  function resetPreparation() {
    inspectionRequest.current += 1;
    previewRequest.current += 1;
    setRowOrder({ kind: "file" });
    setDefaultChoices({});
    setInspection(null); setContractChange(null); setExpandedDestinations({}); setMapping({}); setDefaults({}); setLinkMatches({}); setSelectedSources(new Set()); setSelectionAnchor(null); setPreview(null); setBusy(false); setError("");
  }
  function clearImportedData() {
    const { drafts, clearFile } = useImportDrafts.getState();
    clearFile(drafts[jobScope]?.startedFrom ?? "");
    inspectionRequest.current += 1;
    previewRequest.current += 1;
    setBusy(false); setError("");
  }
  function changeProfile(value: string) {
    if (value !== profile) void replacePreparation(editedPreparation, () => { setProfile(value); setTable(""); resetPreparation(); });
  }
  async function inspectCsv(nextCsv = csvData, nextTable = table) {
    if (!session?.isCurrent() || !profile || !nextTable || !nextCsv.trim()) return;
    const request = ++inspectionRequest.current;
    const isCurrent = () => request === inspectionRequest.current && session.isCurrent();
    setBusy(true); setError("");
    try {
      const [inspected, details, validation, columnTypes] = await Promise.all([
        dataTransferApi.inspectImportCsv(profile, nextTable, nextCsv),
        session.profileDetails(profile).fetch({ force: contractChange !== null }),
        validationApi.getTableValidation(profile, nextTable),
        session.columnTypes.fetch(),
      ]);
      if (!isCurrent()) return;
      const detailTables: { name: string; column_behaviors?: Record<string, ImportColumnBehavior> }[] = details.tables ?? [];
      const behaviors: Record<string, ImportColumnBehavior> = detailTables.find((candidate) => candidate.name === nextTable)?.column_behaviors ?? {};
      const validations: FieldValidation[] = validation.fields ?? [];
      const currencyCodes = (columnTypes.currency_codes ?? columnTypes.currencyCodes ?? []).map(String);
      const choices: Record<string, string[]> = {};
      for (const destination of inspected.destinations) {
        const behavior = behaviors[destination.name];
        const allowed = allowedFieldValues(validations.find((field) => field.data_key === destination.name));
        const sourceOptions: string[] = behavior?.company_source_options?.map((option: { value: string }) => option.value) ?? [];
        const options: string[] = allowed
          ?? (destination.currencyChoice ? currencyCodes
            : sourceOptions.length > 0 ? sourceOptions : behavior?.option_value_aliases?.map((option: { value: string }) => option.value) ?? []);
        const values = [...new Set(options.filter((value) => value !== ""))];
        if (values.length > 0) choices[destination.key] = values;
      }
      setInspection(inspected);
      setContractChange(null);
      setDefaults({});
      setDefaultChoices(choices);
      setMapping(mapSourcesByNameThenPosition(inspected.destinations, inspected.sources, false));
      setLinkMatches(Object.fromEntries(inspected.destinations.filter((destination) => destination.link || destination.moduleReference).map((destination): [string, ImportLinkMatch] => [destination.key, { kind: destination.moduleReference ? "key" : "id" }])));
      setSelectedSources(new Set());
      setSelectionAnchor(null);
      setPreview(null);
    } catch (cause) {
      if (isCurrent()) showError(cause);
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }
  async function pickFile() {
    const request = ++inspectionRequest.current;
    const selected = await open({ multiple: false, filters: [{ name: "CSV", extensions: ["csv"] }] });
    if (request !== inspectionRequest.current || typeof selected !== "string") return;
    setBusy(true); setError("");
    try {
      const data = await dataTransferApi.readImportCsv(selected);
      if (request !== inspectionRequest.current) return;
      await replacePreparation(editedPreparation || (!fileName && !!csvData.trim() && data !== csvData), async () => {
        if (request !== inspectionRequest.current) return;
        setCsvData(data); setFileName(selected.split(/[\\/]/).pop() ?? selected); resetPreparation();
        if (profile && table) await inspectCsv(data, table);
      }, "import-replace-file");
    }
    catch (cause) { if (request === inspectionRequest.current) showError(cause); } finally { if (request === inspectionRequest.current) setBusy(false); }
  }
  function chooseSource(position: number, event: ReactMouseEvent) {
    const next = new Set(selectedSources);
    if (event.shiftKey && selectionAnchor != null) {
      if (!event.ctrlKey && !event.metaKey) next.clear();
      for (let current = Math.min(selectionAnchor, position); current <= Math.max(selectionAnchor, position); current += 1) next.add(current);
    } else if (event.ctrlKey || event.metaKey) { if (next.has(position)) next.delete(position); else next.add(position); setSelectionAnchor(position); }
    else { next.clear(); next.add(position); setSelectionAnchor(position); }
    setSelectedSources(next);
  }
  function beginSourceDrag(position: number, event: ReactDragEvent<HTMLButtonElement>) {
    const positions = selectedSources.has(position) ? orderedSelectedSources : [position];
    if (!selectedSources.has(position)) {
      setSelectedSources(new Set([position]));
      setSelectionAnchor(position);
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", positions.join(","));
  }
  function assignSources(positions: number[], destinationIndex: number) {
    const targetDestinations = destinations.slice(destinationIndex);
    const selected = positions
      .map((position) => sources.find((source) => source.position === position))
      .filter((source): source is ImportSourceColumn => source != null)
      .slice(0, targetDestinations.length);
    if (!selected.length) return;
    const assigned = mapSourcesByNameThenPosition(targetDestinations, selected);
    const lastAssignedIndex = targetDestinations.reduce((last, destination, index) => assigned[destination.key] == null ? last : index, -1);
    const next = { ...mapping };
    for (const key of Object.keys(next)) if (next[key] != null && positions.includes(next[key]!)) next[key] = null;
    for (const destination of targetDestinations.slice(0, lastAssignedIndex + 1)) next[destination.key] = assigned[destination.key];
    remap(next, "import-replace-mapping");
  }
  function setDestination(key: string, raw: string) {
    const value = raw === "unmapped" ? null : Number(raw);
    if (mapping[key] === value) return;
    const next = { ...mapping, [key]: value };
    if (value != null) for (const candidate of Object.keys(next)) if (candidate !== key && next[candidate] === value) next[candidate] = null;
    void replacePreparation(replacesCustomMapping(suggested, mapping, next), () => {
      setMapping(next);
      setPreview(null);
    });
  }
  function remap(next: MappingState, label: string) {
    void replacePreparation(replacesCustomMapping(suggested, mapping, next), () => {
      setMapping(next); setSelectedSources(new Set()); setSelectionAnchor(null); setPreview(null);
    }, label);
  }
  function mapInOrder() { remap(mapSourcesByNameThenPosition(destinations, sources), "import-map-in-order"); }
  function clearMappings() { remap(Object.fromEntries(destinations.map((destination) => [destination.key, null])), "import-clear-all-mappings"); }
  function selectAllSources() { setSelectedSources(new Set(sources.map((source) => source.position))); setSelectionAnchor(sources[0]?.position ?? null); }
  function clearSourceSelection() { setSelectedSources(new Set()); setSelectionAnchor(null); }
  async function preparePreview(order: ImportRowOrder = rowOrder) {
    if (!inspection || contractChange) return;
    const request = ++previewRequest.current;
    setBusy(true); setError("");
    try {
      const [prepared, lastRecord] = await Promise.all([
        dataTransferApi.previewImportCsv(profile, table, inspection.contract, csvData, dateFormat, mappingPayload(destinations, mapping, linkMatches, defaults), order),
        recordsApi.getLastRecord(profile, table, "position"),
      ]);
      if (request !== previewRequest.current) return;
      const draft = useImportDrafts.getState().drafts[draftScope];
      if (!draft || draft.inspection !== inspection || draft.mapping !== mapping || draft.defaults !== defaults ||
        draft.linkMatches !== linkMatches || draft.dateFormat !== dateFormat || draft.rowOrder !== order) return;
      const navigation = navigationBoundsFromResponse(lastRecord);
      if (!navigation) throw new Error("Table row positions are unavailable");
      setPreview({ ...prepared, existingRows: navigation.total });
    }
    catch (cause) { if (request === previewRequest.current) { setPreview(null); showImportError(cause); } } finally { if (request === previewRequest.current) setBusy(false); }
  }
  async function downloadPrepared() {
    if (!preview) return;
    try { const path = await save({ defaultPath: `${table}_prepared.csv`, filters: [{ name: "CSV", extensions: ["csv"] }] }); if (path) await writeTextFile(path, preview.csv); }
    catch (cause) { showError(cause); }
  }
  function startImport() {
    if (!preview || !inspection || !session?.isCurrent() || busy || progress?.status === "running") return;
    const warning: ConfirmRequest | null = importNeedsWarning(preview) ? {
      title: tr("import-confirm-incomplete", { table, rows: preview.sourceRows }),
      description: [
        preview.missingRequired.length ? tr("import-summary-missing-required", { columns: preview.missingRequired.join(", ") }) : "",
        ignoredLabels.length ? tr("import-confirm-ignored", { columns: ignoredLabels.join(", ") }) : "",
      ].filter(Boolean).join(" "),
      tone: "warning", confirmLabel: tr("import-import-rows"),
    } : null;
    const { dates } = preview;
    void guard(async (isCurrent) => {
      if (warning && !(await requestConfirm(warning) && isCurrent())) return false;
      return confirmDates(recordSearchProfile(profile, workspace.selectedProfile), dates, isCurrent);
    }, submitImport).catch(showError);
  }
  async function submitImport() {
    if (!session?.isCurrent() || !inspection || !preview || useImportDrafts.getState().drafts[draftScope]?.preview !== preview) return;
    setBusy(true); setError("");
    try {
      const started = await dataTransferApi.startImportCsv(profile, table, inspection.contract, csvData, dateFormat, mappingPayload(destinations, mapping, linkMatches, defaults), rowOrder);
      if (!session.isCurrent()) return;
      useImportDrafts.getState().setField(jobScope, "startedFrom", draftScope);
      setProgress(started); setProgressOpen(true);
      if (started.status === "failed") { setErrorDialog("import"); void dataTransferApi.dismissImport(started.id).catch(() => {}); }
    } catch (cause) { if (session.isCurrent()) showImportError(cause); } finally { if (session.isCurrent()) setBusy(false); }
  }
  function changeTable(value: string) {
    if (value !== table) void replacePreparation(editedPreparation, () => {
      setTable(value);
      resetPreparation();
      if (csvData.trim()) void inspectCsv(csvData, value);
    });
  }

  function changeDateFormat(value: string) {
    setDateFormat(value as ImportDateFormat);
    setPreview(null);
  }

  // With a preview on screen, the new order is shown straight away.
  function changeRowOrder(value: ImportRowOrder) {
    setRowOrder(value);
    if (preview) {
      setPreview(null);
      void preparePreview(value);
    }
  }

  function changeCsvData(value: string) {
    void replacePreparation(editedPreparation, () => {
      setCsvData(value);
      setFileName("");
      resetPreparation();
    });
  }

  function allowSourceDrop(event: ReactDragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }

  function dropSources(event: ReactDragEvent<HTMLDivElement>, destinationIndex: number) {
    event.preventDefault();
    const positions = event.dataTransfer.getData("text/plain")
      .split(",")
      .map(Number)
      .filter(Number.isInteger);
    assignSources(positions, destinationIndex);
  }

  function changeLinkMatch(destinationKey: string, value: string) {
    if (value !== "id" && value !== "display" && value !== "key" && !value.startsWith("column:")) return;
    const match: ImportLinkMatch = value.startsWith("column:") ? { kind: "column", column: value.slice(7) } : { kind: value as "id" | "display" | "key" };
    setLinkMatches((current) => ({ ...current, [destinationKey]: match }));
    setPreview(null);
  }

  function clearDestination(event: ReactMouseEvent<HTMLButtonElement>, destinationKey: string) {
    event.stopPropagation();
    setDestination(destinationKey, "unmapped");
  }

  const configuredColumns = destinations.filter((destination) => mapping[destination.key] != null || defaults[destination.key]).length;
  const ignoredLabels = preview?.ignoredPositions.map((position) => { const source = sources.find((candidate) => candidate.position === position); return source ? sourceLabel(source) : String(position); }) ?? [];
  const failureProblem = progress?.problem;
  const failureTitle = failureProblem?.calculatedCheck
    ? translateError(failureProblem.calculatedCheck)
    : failureProblem && translateSystemMessage(failureProblem.title);
  const failureFields = new Set(failureProblem?.emptyInputs);
  if (!failureFields.size && failureProblem?.column) failureFields.add(failureProblem.column);
  const failureFile = [
    progress?.csvRow != null ? `${tr("import-problem-row")} ${progress.csvRow}` : "",
    failureProblem?.column ? `${tr("import-problem-column")} ${failureProblem.column}` : "",
  ].filter(Boolean).join(", ") + (failureProblem?.received != null
    ? ` = ${failureProblem.received === "" ? tr("import-problem-empty") : `"${failureProblem.received}"`}` : "");
  const failureLabels = ["error", "file", "database", "help", "script", "inputs", "from"].map((label) => tr(`import-problem-${label}`) + ":");
  // Indented labels sit two columns in; the longest still keeps one space before its text.
  const failureLabelWidth = Math.max(...failureLabels.map((label) => label.length)) + 3;
  const rowName = (row: ImportRowReference) => row.label
    ? tr("import-problem-row-shown", { table: row.table, id: row.rowId, label: row.label })
    : tr("import-problem-row-plain", { table: row.table, id: row.rowId });
  const canOpenRow = (row: ImportRowReference) => canOpenRecord(row.profileName, row.table, row.rowId);
  const openProblemRow = async (row: ImportRowReference) => {
    if (canOpenRow(row) && await openInProfile(row.profileName, () => workspace.openExactRecord(row.profileName, row.table, row.rowId))) navigate("/record?view=form");
  };
  const openProblemScript = async ({ profileName, tableName }: ImportProgress, column: string) => {
    if (await switchRecordProfile(profileName)) navigate(`/logic?${new URLSearchParams({ profile: profileName, table: tableName, column })}`);
  };
  const importFailure = progress?.status === "failed" ? (
    <>
            <p className="font-medium">{tr("import-failure-no-rows-message")}</p>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-mono text-xs">
              <span className="text-destructive-text">{failureLabels[0].padEnd(failureLabelWidth)}{failureTitle ?? ""}</span>
              {failureFile && `\n  ${failureLabels[1].padEnd(failureLabelWidth - 2)}${failureFile}`}
              {failureProblem?.database && `\n  ${failureLabels[2].padEnd(failureLabelWidth - 2)}${translateSystemMessage(failureProblem.database)}`}
              {failureProblem?.databaseSource && `\n  ${failureLabels[6].padEnd(failureLabelWidth - 2)}${failureProblem.databaseSource}`}
              {failureProblem?.databaseSource && failureProblem.databaseRow && <>{"  "}<Button variant="link" size="sm" className="h-auto px-2 py-0 text-xs" disabled={!canOpenRow(failureProblem.databaseRow)} onClick={() => void openProblemRow(failureProblem.databaseRow!)}>{tr("import-problem-open")}</Button></>}
              {failureProblem?.script && <>{`\n  ${failureLabels[4].padEnd(failureLabelWidth - 2)}${failureProblem.script}  `}<Button variant="link" size="sm" className="h-auto px-2 py-0 text-xs" onClick={() => void openProblemScript(progress, failureProblem.column ?? "")}>{tr("import-problem-open-script")}</Button></>}
              {failureProblem?.scriptInputs.map((input, index) => <Fragment key={index}>
                {`\n  ${index === 0 ? failureLabels[5].padEnd(failureLabelWidth - 2) : "".padEnd(failureLabelWidth - 2)}`}
                {input.aggregate ? tr("import-problem-aggregate", { operation: input.aggregate, table: input.table, column: input.column, count: input.aggregatedRows, value: input.value })
                  : `${input.row ? `${rowName(input.row)} → ` : ""}${input.column} = ${input.value === "" ? tr("import-problem-empty") : input.value}`}
                {input.row && <>{"  "}</>}
                {input.row && <Button variant="link" size="sm" className="h-auto px-2 py-0 text-xs" disabled={!canOpenRow(input.row)} onClick={() => void openProblemRow(input.row!)}>{tr("import-problem-open")}</Button>}
              </Fragment>)}
              {failureProblem?.help && `\n  ${failureLabels[3].padEnd(failureLabelWidth - 2)}${translateSystemMessage(failureProblem.help)}`}
            </pre>
            {progress.failedData?.length > 0 && (
              <div>
                <p className="font-medium">{tr("import-failed-row-data")}</p>
                <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_minmax(0,1fr)]">
                  {progress.failedData.map((field) => (
                    <div key={field.column} className={`grid min-w-0 grid-cols-subgrid sm:col-span-2${failureFields.has(field.column) ? " bg-destructive-surface text-destructive-surface-foreground" : ""}`}>
                      <dt className="font-mono text-xs">{field.column}</dt>
                      <dd className="break-all font-mono text-xs">
                        {field.value || tr("invoice-review-empty")}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
    </>
  ) : null;

  return (
    <PageLayout>
      <PageHeader
        icon={<FileInput className="h-6 w-6 text-primary-text" />}
        title={tr("import-title")}
        hint="import-lead"
      />
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {error}
          </ErrorAlert>
      )}
      {importFailure && (
        <ErrorAlert
          className="border-destructive-text bg-destructive-surface text-destructive-surface-foreground *:data-[slot=alert-description]:text-foreground [&>svg]:text-destructive-text"
          descriptionClassName="space-y-3"
        >
          {importFailure}
        </ErrorAlert>
      )}
      <MessageDialog
        open={progress?.status === "running" && progressOpen}
        onOpenChange={setProgressOpen}
        title={tr("import-progress-heading", { table: progress?.tableName ?? table })}
        description={tr("import-progress-hint")}
      >
          {progress?.status === "running" && (
            <div className="space-y-4">
              <p className="text-sm font-medium">
                {tr("import-progress-rows", { inserted: progress.stagedRows, total: progress.totalRows })}
              </p>
              <Progress value={progress.percent} aria-label={tr("import-progress-label")} />
              <dl className="layout-cards grid gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">{tr("import-progress-elapsed")}</dt>
                  <dd>{duration(progress.elapsedSeconds)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{tr("import-progress-rate")}</dt>
                  <dd>
                    {progress.rowsPerSecond == null ? tr("import-progress-unknown-yet") : tr("import-progress-rate-value", { rows: progress.rowsPerSecond })}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{tr("import-progress-remaining")}</dt>
                  <dd>{duration(progress.remainingSeconds)}</dd>
                </div>
              </dl>
            </div>
          )}
      </MessageDialog>
      <Card>
        <CardHeader>
          <CardTitle>{tr("import-csv-file")}</CardTitle>
          {inspection && (
            <CardDescription>{tr("import-carried", { scope: profile, table })}</CardDescription>
          )}
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="layout-fields grid gap-4" inert={busy || progress?.status === "running"}>
            <div className="space-y-2">
              <Label>{tr("import-scope")}</Label>
              <Select value={profile} onValueChange={changeProfile} disabled={busy}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={tr("import-choose-scope")} />
                </SelectTrigger>
                <SelectContent>
                  {scopes.map((scope) => (
                    <SelectItem key={scope.name} value={scope.name}>{scope.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{tr("import-target-tables")}</Label>
              <Select
                value={table}
                onValueChange={changeTable}
                disabled={!profile || busy}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={tr("import-choose-table")} />
                </SelectTrigger>
                <SelectContent>
                  {tables.map((candidate) => (
                    <SelectItem key={candidate} value={candidate}>{candidate}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <TableKindFilter />
            </div>
            <div className="space-y-2 col-span-full">
              <Label>{tr("import-csv-file")}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" onClick={() => void pickFile()} disabled={busy}>
                  <Upload />
                  {tr("gui-browse")}
                </Button>
                {fileName && (
                  <Badge variant="secondary" className="max-w-full break-all">{fileName}</Badge>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">{tr("import-date-format")}<Hint id="import-date-format-hint" /></Label>
              <Select
                value={dateFormat}
                onValueChange={changeDateFormat}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATE_FORMATS.map((format) => (
                    <SelectItem key={format.value} value={format.value}>{tr(format.key)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Disclosure open={csvOpen} onOpenChange={setCsvOpen} className="space-y-2 col-span-full">
              <DisclosureTrigger className="cursor-pointer text-sm font-medium">{tr("import-csv-data")}<Hint id="import-csv-format-hint" /></DisclosureTrigger><DisclosureContent>
              <div className="mt-2 space-y-2">
                <Textarea
                  id="csv-data"
                  rows={12}
                  value={csvData}
                  onChange={(event) => changeCsvData(event.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </DisclosureContent></Disclosure>
          </div>
          <ImportNotice profile={profile} table={table} />
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => navigate("/")}>{tr("common-cancel")}</Button>
            <Button
              onClick={() => void replacePreparation(editedMapping, () => inspectCsv(), "import-read-columns")}
              disabled={busy || progress?.status === "running" || !profile || !table || !csvData.trim()}
            >
              {tr("import-read-columns")}
            </Button>
          </div>
          {inspection && (
            <section className="space-y-4 border-t pt-5" inert={busy || progress?.status === "running"}>
              <div>
                <h2 className="flex items-center gap-1.5 text-lg font-semibold">{tr("import-mapping-heading", { table })}<Hint id={["import-mapping-hint", "import-default-value-hint"]} /></h2>
              </div>
              {contractChange && <FeedbackAlert tone="warning">
                <p>{tr(`import-contract-${contractChange}`, { table })}</p>
                <Button type="button" variant="outline" size="sm" className="mt-2"
                  onClick={() => void replacePreparation(editedMapping, () => inspectCsv(), "import-read-columns")}>
                  {tr("import-read-columns")}
                </Button>
              </FeedbackAlert>}
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{configuredColumns} {tr("import-summary-mapped-short")}</Badge>
                <Badge variant="outline">
                  {destinations.length - configuredColumns}
                  {" "}
                  {tr("import-summary-attention-short")}
                </Badge>
                <span className={uiText.help}>
                  {tr("import-mapping-rows", { rows: inspection.sourceRows })}
                </span>
              </div>
              {verificationDestinations.length > 0 && (<FeedbackAlert tone="info">{tr("import-from-verification-hint")}</FeedbackAlert>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={mapInOrder}>
                  {tr("import-map-in-order")}
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={clearMappings}>
                  {tr("import-clear-all-mappings")}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={selectAllSources}>
                  {tr("import-select-all-columns")}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={clearSourceSelection}>
                  {tr("import-clear-selection")}
                </Button>
              </div>
              <div className="layout-panels grid min-w-0 gap-3">
                <section className={mappingStyles.panel}>
                  <div className="flex h-10 items-center justify-between gap-2">
                    <h3 className="font-semibold">{tr("import-csv-columns")}</h3>
                    <span className={uiText.hint}>
                      {selectedSources.size}
                      {" / "}
                      {sources.length}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {sources.map((source) => {
                      const selected = selectedSources.has(source.position);
                      const target = usedSources.get(source.position);
                      return (
                        <button
                          key={source.position}
                          type="button"
                          draggable
                          onClick={(event) => chooseSource(source.position, event)}
                          onDragStart={(event) => beginSourceDrag(source.position, event)}
                          className={`${mappingStyles.sourceRow} ${selected
                            ? "border-ring bg-primary-surface text-primary-surface-foreground"
                            : target ? "border-success-text bg-success-surface text-success-surface-foreground" : "hover:bg-muted"}`}
                        >
                          {selected && (
                            <span className="flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
                              {selectedSourceOrder.get(source.position)}
                            </span>
                          )}
                          <code className="min-w-0 flex-1 truncate text-xs">
                            {source.name || tr("import-source-column", { position: source.position })}
                          </code>
                          <small className="max-w-[35%] truncate text-muted-foreground">
                            {source.example}
                          </small>
                          {target && (
                            <small className="max-w-[30%] truncate text-success-text">
                              {"→ "}
                              {target}
                            </small>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
                <section className={mappingStyles.panel}>
                  <div className="flex h-10 items-center">
                    <h3 className="font-semibold">{tr("import-table-columns")}</h3>
                  </div>
                  <div className="space-y-1">
                    {destinations.map((destination, index) => {
                      const chosen = mapping[destination.key];
                      const linkMatch = linkMatches[destination.key];
                      const expanded = expandedDestinations[destination.key] ?? false;
                      return (
                        <div
                          key={destination.key}
                          onClick={() => assignSources(orderedSelectedSources, index)}
                          onDragOver={allowSourceDrop}
                          onDrop={(event) => dropSources(event, index)}
                          className={`grid min-w-0 grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-x-2 gap-y-1 rounded-md border px-2 py-1 max-sm:grid-cols-[2rem_minmax(0,1fr)_2rem] ${chosen ? "border-ring" : ""}`}
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label={`${destination.name}: ${tr("td-col-options")}`}
                            aria-expanded={expanded}
                            aria-controls={`import-options-${destination.key}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setExpandedDestinations((current) => ({ ...current, [destination.key]: !expanded }));
                            }}
                          >
                            <ChevronRight className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-90" : ""}`} />
                          </Button>
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <code className="min-w-0 break-words text-sm font-semibold">{destination.name}</code>
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <div className="flex items-center gap-1">
                                <small className="min-w-0 break-words text-muted-foreground">
                                  {destination.logicalType}
                                </small>
                                {destination.required && (
                                  <Badge variant="outline" className="shrink-0 px-1 py-0 text-xs">
                                    {tr("import-required-short")}
                                    {destination.requiredBy.length > 0 && ` (${tr("column-required-by", { columns: destination.requiredBy.join(", ") })})`}
                                  </Badge>
                                )}
                                {destination.verification && (
                                  <Badge variant="secondary" className="shrink-0 px-1 py-0 text-xs">
                                    {tr("import-from-verify-short")}
                                  </Badge>
                                )}
                              </div>
                              {destination.link && (
                                <small className="min-w-0 break-words text-muted-foreground">
                                  {"→ "}
                                  {destination.linkTarget}
                                </small>
                              )}
                              {destination.verification && (
                                <small className="min-w-0 break-words text-muted-foreground">
                                  {"← "}
                                  {destination.verificationSource}
                                </small>
                              )}
                            </div>
                          </div>
                          <div className="flex min-w-0 items-center gap-2 max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-2" onClick={(event) => event.stopPropagation()}>
                            <Select
                              value={chosen == null ? "unmapped" : String(chosen)}
                              onValueChange={(value) => setDestination(destination.key, value)}
                            >
                              <SelectTrigger className={mappingStyles.select}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="unmapped">{tr("import-destination-unmapped")}</SelectItem>
                                {sources.map((source) => (
                                  <SelectItem
                                    key={source.position}
                                    value={String(source.position)}
                                    disabled={usedSources.has(source.position) && chosen !== source.position}
                                  >
                                    {sourceLabel(source)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 max-sm:col-start-3 max-sm:row-start-1"
                            title={tr("import-clear-mapping")}
                            aria-label={tr("import-clear-mapping")}
                            disabled={chosen == null}
                            onClick={(event) => clearDestination(event, destination.key)}
                          >
                            <X />
                          </Button>
                          <div id={`import-options-${destination.key}`} hidden={!expanded} className={`col-span-4 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 max-sm:col-span-3 ${expanded ? "flex" : "hidden"}`} onClick={(event) => event.stopPropagation()}>
                            <label className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs" title={tr("import-use-default-value")}>
                              <Checkbox
                                className="shrink-0"
                                checked={defaults[destination.key] !== undefined}
                                onCheckedChange={(checked) => {
                                  setDefaults((current) => {
                                    const next = { ...current };
                                    if (checked === true) next[destination.key] = "";
                                    else delete next[destination.key];
                                    return next;
                                  });
                                  setPreview(null);
                                }}
                              />
                              <span>{tr("import-default-value")}</span>
                            </label>
                            {defaults[destination.key] !== undefined && (defaultChoices[destination.key] ? <Select
                              value={defaults[destination.key]}
                              onValueChange={(value) => {
                                setDefaults((current) => ({ ...current, [destination.key]: value }));
                                setPreview(null);
                              }}
                            >
                              <SelectTrigger className={`${mappingStyles.select} basis-40`} aria-label={`${destination.name}: ${tr("import-default-value")}`}>
                                <SelectValue placeholder={tr("import-default-value")} />
                              </SelectTrigger>
                              <SelectContent>
                                {defaultChoices[destination.key].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                              </SelectContent>
                            </Select> : <Input
                              className={`${mappingStyles.select} basis-40`}
                              aria-label={`${destination.name}: ${tr("import-default-value")}`}
                              placeholder={tr("import-default-value")}
                              value={defaults[destination.key] ?? ""}
                              onChange={(event) => {
                                setDefaults((current) => ({ ...current, [destination.key]: event.target.value }));
                                setPreview(null);
                              }}
                            />)}
                            {(destination.link || destination.moduleReference) && (
                              <Select
                                value={linkMatch?.kind === "column" ? `column:${linkMatch.column}` : linkMatch?.kind ?? (destination.moduleReference ? "key" : "id")}
                                onValueChange={(value) => changeLinkMatch(destination.key, value)}
                              >
                                <SelectTrigger
                                  className={`${mappingStyles.select} basis-40`}
                                  aria-label={tr(destination.moduleReference ? "import-reference-match-mode" : "import-link-match-mode")}
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {destination.moduleReference ? <>
                                    <SelectItem value="key">{tr("import-reference-match-key")}</SelectItem>
                                    <SelectItem value="id">{tr("import-link-match-id")}</SelectItem>
                                  </> : <>
                                    <SelectItem value="id">{tr("import-link-match-id")}</SelectItem>
                                    <SelectItem value="display">
                                      {tr("import-link-match-display", { columns: destination.linkDisplayColumns.join(" + ") || tr("import-link-no-display-columns") })}
                                    </SelectItem>
                                    {destination.linkMatchColumns.map((column) => (
                                      <SelectItem key={column} value={`column:${column}`}>{tr("import-link-match-column", { column })}</SelectItem>
                                    ))}
                                  </>}
                                </SelectContent>
                              </Select>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-2">
                  <Label htmlFor="import-row-order">{tr("import-row-order")}</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={rowOrder.kind} disabled={busy} onValueChange={(value) => {
                      if (value === "file" || value === "reversed") changeRowOrder({ kind: value });
                    }}>
                      <SelectTrigger id="import-row-order" className="w-56 max-sm:w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="file">{tr("import-row-order-file")}</SelectItem>
                        <SelectItem value="reversed">{tr("import-row-order-reversed")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button onClick={() => void preparePreview()} disabled={busy || !!contractChange || configuredColumns === 0}>
                  {tr("import-to-preview")}
                </Button>
              </div>
            </section>
          )}
          {preview && (
            <section className="space-y-5 border-t pt-5">
              <h2 className="text-lg font-semibold">{tr("import-preview-heading", { table })}</h2>
              <dl className="layout-cards grid gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">{tr("import-summary-rows")}</dt>
                  <dd className="font-semibold">{preview.sourceRows}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{tr("import-target-tables")} · {tr("tables-row-count")}</dt>
                  <dd className="font-semibold">{preview.existingRows}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{tr("import-summary-columns-used")}</dt>
                  <dd>{preview.columns.join(", ")}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{tr("import-summary-ignored")}</dt>
                  <dd>{ignoredLabels.join(", ") || "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{tr("import-summary-empty")}</dt>
                  <dd>{preview.emptyColumns.join(", ") || "—"}</dd>
                </div>
              </dl>
              {preview.missingRequired.length > 0 && (
                <ErrorAlert>
                    {tr("import-summary-missing-required", { columns: preview.missingRequired.join(", ") })}
                  </ErrorAlert>
              )}
              <div className="max-h-[420px] overflow-auto rounded-lg border">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card">
                    <TableRow>
                      <TableHead className="whitespace-nowrap text-right font-mono text-xs text-muted-foreground tabular-nums"><span className="inline-flex items-center gap-1.5">{tr("import-preview-import-row")}<Hint id="import-preview-order-hint" args={{ rows: preview.existingRows }} /></span></TableHead>
                      {preview.columns.map((column) => (
                        <TableHead key={column} className="whitespace-nowrap font-mono text-xs">
                          {column}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.map((row, rowIndex) => (
                      <Fragment key={rowIndex}>
                      {preview.hiddenRows > 0 && rowIndex === preview.rowsBeforeHidden && (
                        <TableRow>
                          <TableCell colSpan={preview.columns.length + 1} className="text-center text-xs text-muted-foreground">
                            {tr("import-preview-more-rows", { rows: preview.hiddenRows })}
                          </TableCell>
                        </TableRow>
                      )}
                      <TableRow>
                        <TableCell
                          className="text-right font-mono text-xs text-muted-foreground tabular-nums"
                          title={`${tr("import-preview-file-row")}: ${preview.csvRows[rowIndex]}`}
                        >
                          {preview.existingRows + rowIndex + 1 + (rowIndex >= preview.rowsBeforeHidden ? preview.hiddenRows : 0)}
                        </TableCell>
                        {preview.columns.map((column, columnIndex) => (
                          <TableCell
                            key={column}
                            className="max-w-[220px] truncate font-mono text-xs"
                            title={row[columnIndex] ?? ""}
                          >
                            {row[columnIndex] ?? ""}
                          </TableCell>
                        ))}
                      </TableRow>
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Disclosure open={preparedCsvOpen} onOpenChange={setPreparedCsvOpen} className="rounded-lg border p-3">
                <DisclosureTrigger className="cursor-pointer font-medium">{tr("import-prepared-csv")}<Hint id="import-prepared-csv-hint" /></DisclosureTrigger><DisclosureContent>
                <pre className="mt-2 max-h-[300px] overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs">
                  {preview.csv}
                </pre>
              </DisclosureContent></Disclosure>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => void downloadPrepared()}>
                  <Download />
                  {tr("import-download-prepared")}
                </Button>
                <Button onClick={() => void startImport()} disabled={busy || progress?.status === "running"}>
                  <Upload />
                  {tr("import-import-rows")}
                </Button>
              </div>
            </section>
          )}
        </CardContent>
      </Card>
      {progress?.status === "running" && !progressOpen && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">{tr("import-progress-heading", { table: progress.tableName })}<Hint id="import-progress-hint" /></CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm font-medium">
              {tr("import-progress-rows", { inserted: progress.stagedRows, total: progress.totalRows })}
            </p>
            <Progress value={progress.percent} aria-label={tr("import-progress-label")} />
            <dl className="layout-cards grid gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">{tr("import-progress-elapsed")}</dt>
                <dd>{duration(progress.elapsedSeconds)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{tr("import-progress-rate")}</dt>
                <dd>
                  {progress.rowsPerSecond == null ? tr("import-progress-unknown-yet") : tr("import-progress-rate-value", { rows: progress.rowsPerSecond })}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{tr("import-progress-remaining")}</dt>
                <dd>{duration(progress.remainingSeconds)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      )}
      <MessageDialog
        open={errorDialog === "page" ? error !== "" : errorDialog === "import" && importFailure !== null}
        onOpenChange={(open) => { if (!open) setErrorDialog(null); }}
        className="sm:max-w-xl"
        title={tr("msg-error")}
        titleClassName="text-destructive-text"
      >
        <div className="max-h-[min(60vh,32rem)] space-y-3 overflow-y-auto text-sm">
          {errorDialog === "page"
            ? <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{error}</p>
            : importFailure}
        </div>
      </MessageDialog>
      <MessageDialog
        open={successOpen}
        onOpenChange={setSuccessOpen}
        title={(
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-text" />
            {tr("import-success-title")}
          </span>
        )}
        description={tr(
          "import-success-message",
          {
            inserted: progress?.insertedRows ?? 0,
            source_rows: progress?.totalRows ?? 0,
            table: progress?.tableName ?? table
          }
        )}
      >
        <p className="text-sm">{tr("import-progress-elapsed")}: {duration(progress?.elapsedSeconds ?? null)}</p>
      </MessageDialog>
    </PageLayout>
  );
}
