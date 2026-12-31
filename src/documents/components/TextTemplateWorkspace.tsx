import { useImperativeHandle, useMemo, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { ChevronLeft, FileDown, FileUp, Save } from "lucide-react";
import { toast } from "sonner";
import type { ProfileTemplateAccess } from "@/auth/authz";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { DEFAULT_TEXT_PDF_LAYOUT, documentsApi, type TextTemplateOutline } from "@/documents/api";
import {
  changedList, matchTextTemplateTables, matchesSavedTables, startTable, textTemplateAttachment,
  type ExistingTextTables, type TableMatch, type TextSourceTable,
} from "@/documents/lib/invoiceHydration";
import type { ApplyInvoiceTemplateMapping, TemplateModuleMapping } from "@/documents/lib/invoiceTemplateMapping";
import { invoiceTemplatesFromResponse, mappingFields, namedTemplate, profileTemplateActions, templateAccess, templateHeads, templatesInScope, unboundFields, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { activateDocumentTemplate } from "@/documents/lib/templateActivation";
import {
  attachmentChoices, copyTextDraft, documentTemplateEdited, draftPublication, draftRegistrationSignature,
  importedName, importedText, templateDrafts, type PrivateTemplateDraft,
} from "@/documents/lib/templateDraft";
import { validLayout } from "@/documents/textEditor/pageFit";
import { translate as tr, translateError } from "@/i18n";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { canonicalTableName } from "@/tables/lib/tableNames";
import { useWorkspace } from "@/workspace/store";
import type { WorkspaceSession } from "@/workspace/workspaceCache";
import type { TemplateLeaveRef } from "./DocumentTemplatesSection";
import { TemplateReview } from "./TemplateReview";
import { TemplateScopeSetting } from "./TemplateScopeSetting";
import { versionLabel } from "./TemplateLibrary";
import { TextTemplateEditor } from "./TextTemplateEditor";
import { InvoiceTemplateMappingEditor } from "./InvoiceTemplateMappingEditor";
import { ExistingTemplateMapping, ExistingTextTemplateTables } from "./TextTemplateTables";
import { TextTemplateTestData } from "./TextTemplateTestData";

export async function pickTextSource(current: () => boolean) {
  const path = await open({ filters: [{ name: "Text", extensions: ["txt"] }] });
  if (typeof path !== "string" || !current()) return;
  const filename = path.split(/[\\/]/).at(-1) || "invoice.txt";
  try {
    const source = importedText(await documentsApi.renderTemplate(path));
    if (current()) return { filename, source };
  } catch (cause) {
    throw new Error(tr("template-workspace-import-error", { error: translateError(cause) }));
  }
}

export function tableProblem(match: Exclude<TableMatch, ExistingTextTables>) {
  return match.kind === "shared" ? tr("text-template-shared", { table: match.table, path: match.path })
    : match.kind === "unknown" ? tr("text-template-unknown", { path: match.path })
    : match.kind === "link" ? (match.use ? tr("text-template-link", { path: match.path, name: match.use }) : tr("text-template-link-unnamed", { path: match.path }))
    : match.kind === "mixed" ? tr("text-template-mixed", { path: match.path, table: match.table })
    : match.kind === "noParent" ? tr("text-template-no-parent", { list: match.scope.replaceAll("[]", "") })
    : tr("text-template-no-link", { list: match.scope.replaceAll("[]", ""), table: match.table, parent: match.parent });
}

function templateConflict({ templateName: name, existingTables: saved }: InvoiceTemplateSummary, match: ExistingTextTables) {
  if (!saved) return tr("text-template-attach-again");
  if (match.root !== saved.root_table) return tr("text-template-root-changed", { name, saved: saved.root_table, table: match.root });
  const list = changedList(match, saved);
  return list ? tr("text-template-list-changed", { name, list: list.scope.replaceAll("[]", ""), saved: list.saved, table: list.table })
    : tr("text-template-attach-again");
}

const NO_LIBRARY: InvoiceTemplateSummary[] = [];

export function TextTemplateWorkspace({ initial, initialRecordId, profile, access, session, libraryTables, profileTables, library, installed, moduleMapping, columnTypes, columnTypeGroups, linkTargets, canPublish, beforeLeave, onClose, onPublished }: {
  initial: PrivateTemplateDraft;
  initialRecordId?: string;
  profile: string;
  access: ProfileTemplateAccess;
  session: WorkspaceSession;
  libraryTables: TextSourceTable[];
  profileTables: TextSourceTable[];
  library: InvoiceTemplateSummary[];
  installed: InvoiceTemplateSummary[];
  moduleMapping: TemplateModuleMapping;
  columnTypes: string[];
  columnTypeGroups: Record<string, string[]>;
  linkTargets: string[];
  canPublish: boolean;
  beforeLeave: TemplateLeaveRef;
  onClose: () => void;
  onPublished: (name: string, root: string, created: boolean, local: boolean) => Promise<void>;
}) {
  const store = templateDrafts(session, profile, access);
  const [draft, setDraft] = useState(initial);
  const profileLocal = access === "creator" || !!draft.profileLocal;
  const profileAccess = templateAccess(access, profileLocal);
  // Only a new template can choose. A saved or published one keeps its place.
  const canChooseScope = access === "admin" && profile !== "global" && !draft.base && !draft.registered;
  const tables = profileLocal ? profileTables : libraryTables;
  const catalogue = profileLocal ? NO_LIBRARY : library;
  const enabled = useMemo(() => templatesInScope(installed, profileLocal), [installed, profileLocal]);
  const otherScope = useMemo(() => templatesInScope(installed, !profileLocal), [installed, profileLocal]);
  const [saved, setSaved] = useState(initial.id ? initial : undefined);
  const [editorKey, setEditorKey] = useState(0);
  const [listRows, setListRows] = useState<Record<string, number>>({});
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [actual, setActual] = useState(false);
  const [sample, setSample] = useState("");
  const [outline, setOutline] = useState<TextTemplateOutline>();
  const [fields, setFields] = useState<string[]>();
  const [inferredRoot, setInferredRoot] = useState("");
  const [review, setReview] = useState<{ fields: string[]; signature: string }>();
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manualMapping, setManualMapping] = useState(false);
  const linkControls = useRef<HTMLDivElement>(null);
  const { source, layout, parentLinks, filename, createTable } = draft;
  const name = draft.name.trim();
  const creating = createTable !== null;
  const active = draft.base?.active ? namedTemplate(enabled, name, "text") : undefined;
  const published = namedTemplate(catalogue, name, "text");
  const editing = draft.base && (active ?? published);
  const canSave = !profileAccess || !draft.base || (!!active && profileTemplateActions(profileAccess, active).canEdit);
  const mapped = !!active && !active.existingTables;
  const savedTables = active?.existingTables;
  // Keep the installed bindings through layout edits, including mapped and renamed columns.
  const reuse = !!savedTables && !!active && (active.sourceCode === source
    || !profileAccess && !!fields && !unboundFields(fields, active).length);
  const candidates = useMemo(() => tables.filter(table => table.issued !== "list" && startTable(tables, table.name, profile) === table), [tables, profile]);
  const match = useMemo(() => !creating && !mapped && !reuse && outline && !outline.problem && fields?.length
    ? matchTextTemplateTables(fields, profile, tables, outline.tags.filter(tag => tag.kind === "open").map(tag => tag.path))
    : null, [creating, mapped, reuse, outline, fields, profile, tables]);
  const matched = match?.kind === "existing" ? match : null;
  const mapping = mappingFields(fields ?? [], active);
  const explicit = !profileAccess && !creating && !reuse && (mapped ? !!mapping.fields.length : manualMapping || !!active?.customFields || !!match && (!matched
    || !!draft.root && draft.root !== matched.root || !!savedTables && !matchesSavedTables(matched, savedTables)));
  const mappedPreview = useMemo(() => {
    if (!active || !savedTables || !reuse || profileAccess) return false;
    const saved = matchTextTemplateTables(active.fieldPaths, profile, tables);
    return !!active.customFields || saved.kind !== "existing" || !matchesSavedTables(saved, savedTables);
  }, [active, savedTables, reuse, profileAccess, profile, tables]);
  const attachment = useMemo(() => matched && !explicit ? textTemplateAttachment(matched, attachmentChoices(matched, parentLinks), savedTables) : undefined,
    [matched, parentLinks, savedTables, explicit]);
  const root = draft.root || matched?.root || inferredRoot;
  const table = creating ? createTable.trim() : root;
  const signature = draftRegistrationSignature(name, table, source, layout);
  const heads = templateHeads(name, catalogue, enabled, "text");
  const duplicate = namedTemplate(otherScope, name) ?? (!draft.base && !draft.registered && (published ?? namedTemplate(enabled, name)));
  const blocked = stale || (!duplicate && !draft.registered && draftPublication(draft, heads, signature) === "stale")
    || (draft.registered && signature !== draft.registered.signature);
  const problem = duplicate ? tr("text-template-name-used", { name, table: duplicate.inputTableName })
    : creating && table && tables.some(item => item.profileName === profile && canonicalTableName(item.name) === canonicalTableName(table)) ? tr("template-workspace-table-used", { table })
    : mapping.unsupported.length ? tr("invoice-template-fields-unbound", { fields: mapping.unsupported.join(", ") })
    : explicit ? ""
    : match && match.kind !== "existing" ? tableProblem(match)
    : matched && active && savedTables && !matchesSavedTables(matched, savedTables)
      ? profileAccess ? tr("profile-templates-keep-links") : templateConflict(active, matched)
    : matched && root !== matched.root ? tr("template-workspace-root-conflict", { root, table: matched.root }) : "";
  const needsLink = !!matched && !explicit && !problem && !attachment;
  const unchanged = active && source === active.sourceCode && !draft.registered && Object.keys(DEFAULT_TEXT_PDF_LAYOUT)
    .every(key => layout[key as keyof typeof layout] === (active.pdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT)[key as keyof typeof layout]);
  const ready = canPublish && canSave && !unchanged && !!name && !!table && !!source.trim() && !!sample && !!outline && !outline.problem && !!fields
    && validLayout(layout) && !blocked && !problem && (creating || mapped || reuse || explicit || !!attachment);
  const guard = useGuardedAction(session, profile, draft, tables, catalogue, enabled, listRows, positions, values, review, manualMapping);
  const publishGuard = useGuardedAction(session, profile, profileAccess, draft, tables, catalogue, enabled, outline, fields, sample, review, canPublish);
  const title = name || tr("nav-new-document-template");
  const dirty = saved ? JSON.stringify(saved) !== JSON.stringify(draft)
    : documentTemplateEdited({
      name: draft.name, table: draft.root, source, layout, path: filename, listRows: {}, positions: {}, values: {}, sampleEdited: false,
    }, editing, DEFAULT_TEXT_PDF_LAYOUT) || creating || !!draft.registered || Object.keys(parentLinks).length > 0;
  const sampleEdited = Object.keys(values).length > 0 || Object.values(positions).some(n => n !== 1) || Object.values(listRows).some(n => n !== 2);
  const discard = tr("template-draft-discard", { name: title, profile });
  function leave(done: () => void) {
    if (busy) return;
    void guard(null, async current => {
      if (await confirmUnsavedChanges(dirty || sampleEdited, discard) && current()) done();
    });
  }
  useImperativeHandle(beforeLeave, () => leave);

  function changeSource(value: string) {
    setOutline(undefined); setFields(undefined); setSample(""); setReview(undefined); setError("");
    if (matched) setInferredRoot(matched.root);
    setDraft(current => ({ ...current, source: value }));
  }

  function switchScope(local: boolean) {
    if (busy || !canChooseScope || local === profileLocal) return;
    // The editor reads the same text again with the tables of the new place.
    setOutline(undefined); setFields(undefined); setSample(""); setReview(undefined); setError("");
    setStale(false); setManualMapping(false); setInferredRoot("");
    setDraft(current => ({
      ...current, profileLocal: local || undefined, createTable: null,
      root: startTable(local ? profileTables : libraryTables, current.root, profile) ? current.root : "",
    }));
  }

  async function replaceFile(current: () => boolean) {
    setBusy(true);
    try {
      const file = await pickTextSource(current);
      if (!file || !current()) return;
      if (!await confirmUnsavedChanges(dirty || sampleEdited, tr("template-draft-replace", { name: title, replacement: file.filename })) || !current()) return;
      changeSource(file.source);
      setDraft(previous => ({ ...previous, filename: file.filename, name: previous.name || importedName(file.filename) }));
      setInferredRoot(""); setEditorKey(value => value + 1);
      setPositions({}); setListRows({}); setValues({}); setActual(false);
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { setBusy(false); }
  }

  async function exportSource(current: () => boolean) {
    const stem = name.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 100) || "template";
    try {
      const path = await save({ defaultPath: `${stem}.txt`, filters: [{ name: "Text", extensions: ["txt"] }] });
      if (!path || !current()) return;
      await writeTextFile(path, source);
      if (current()) toast.success(tr("template-workspace-exported"));
    } catch (cause) {
      if (current()) setError(translateError(cause));
    }
  }

  function makeCopy() {
    setDraft(copyTextDraft(draft, [...library, ...installed], savedTables));
    setStale(false); setSaved(undefined); setError(""); setReview(undefined);
  }

  function saveDraft() {
    if (!session.isCurrent() || profile !== useWorkspace.getState().selectedProfile) return;
    const snapshot = store.save(draft);
    if (!snapshot) return;
    setSaved(snapshot); setDraft(snapshot);
    toast.success(tr("template-workspace-saved"));
  }

  async function openReview(current: () => boolean) {
    if (!ready || !fields || busy) return;
    setBusy(true); setError("");
    try {
      const [contract] = await Promise.all([
        documentsApi.parseInvoiceTemplateContract(source, "text"),
        documentsApi.renderTextInvoice(source, sample),
      ]);
      if (!current()) return;
      if (contract.length !== fields.length || !contract.every(path => fields.includes(path))) throw new Error(tr("template-workspace-review-again"));
      setReview({ fields: contract, signature });
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { setBusy(false); }
  }

  async function publish(mapping: ApplyInvoiceTemplateMapping) {
    if (busy || !ready || !review || review.signature !== signature) return;
    await publishGuard(null, async isCurrent => {
      const generation = currentGeneration();
      const sessionCurrent = () => session.isCurrent() && isCurrentGeneration(generation);
      const profileCurrent = () => sessionCurrent() && !isSwitching() && useWorkspace.getState().selectedProfile === profile;
      const current = () => isCurrent() && profileCurrent();
      if (!current()) return;
      const registered = draft.registered;
      let recovery = registered ? draft : undefined;
      setBusy(true); setError("");
      try {
        if (profileAccess) {
          const existingTables = attachment ?? savedTables;
          if (!existingTables || creating || mapped || registered) throw new Error(tr("template-workspace-review-again"));
          await documentsApi.saveProfileDocumentTemplate({
            profileName: profile, templateName: name, templateSource: source, format: "text", pdfLayout: layout,
            existingTables, expectedTemplateVersionId: profileAccess === "admin" ? active?.templateVersionId : undefined,
          });
          if (sessionCurrent()) {
            store.discard(draft.id);
            session.invalidateCounts();
          }
          if (current()) await onPublished(name, table, false, true);
          return;
        }
        const names = mapping.tables.map(item => String(item.definition.table_name));
        const conflict = names.find(item => tables.some(candidate => candidate.profileName === profile && canonicalTableName(candidate.name) === canonicalTableName(item)));
        if (conflict) throw new Error(tr("template-workspace-table-used", { table: conflict }));
        const response = await activateDocumentTemplate(tr, {
          profile, name, version: tr(registered ? "template-workspace-pending" : "invoice-mapping-new-version"),
          versionId: registered?.id ?? "", tables: names, attachment: mapping.existingTables ?? savedTables,
          replacing: !!active, current, sessionCurrent, profileCurrent,
          verify: async () => {
            const [library, inProfile] = await Promise.all([
              documentsApi.listDocumentTemplates("text", name), documentsApi.listEnabledDocumentTemplates(profile),
            ]);
            const latest = templateHeads(name, invoiceTemplatesFromResponse(library), invoiceTemplatesFromResponse(inProfile));
            if (draftPublication(draft, latest, signature) === "stale") {
              if (current()) setStale(true);
              throw new Error(tr("template-workspace-stale"));
            }
          },
          publish: registered ? undefined : async () => {
            const result = await documentsApi.registerInvoiceTemplate(name, table, source, "", "text", layout);
            const version = result.template_version ?? result.templateVersion;
            const id = String(version?.id ?? version?.template_version_id ?? version?.templateVersionId ?? "");
            if (/^[1-9]\d*$/.test(id)) recovery = store.save({ ...draft, registered: { id, signature } });
            return id;
          },
          apply: id => documentsApi.applyInvoiceTemplateTable(profile, name, id, mapping.tables, mapping.fieldBindings, { existingTables: mapping.existingTables }),
          invalidate: () => {
            store.discard(recovery?.id ?? draft.id);
            session.invalidateAll();
            useWorkspace.getState().bumpSchemaRevision();
          },
        });
        if (!response || !current()) return;
        if (!response.success) throw new Error(tr("msg-the-template-was-refused"));
        await onPublished(name, table, creating, false);
      } catch (cause) {
        if (!current()) return;
        if (recovery) { setSaved(recovery); setDraft(recovery); }
        setReview(undefined);
        setError(translateError(cause));
      } finally { setBusy(false); }
    });
  }

  return <div className="min-w-0 space-y-3" data-dirty={dirty || sampleEdited || undefined} data-unsaved-description={discard}>
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => leave(onClose)}>
        <ChevronLeft />{tr("nav-document-templates")}
      </Button>
      <Badge variant="secondary">{tr(draft.registered ? "template-workspace-pending" : "template-workspace-private")}</Badge>
      <span className="min-w-0 flex-1 break-words text-sm text-muted-foreground">
        {profile}{active && <> · {tr("template-workspace-active")} {versionLabel(active)}</>}
        {filename && <> · {filename}</>}
      </span>
      <Button variant="outline" disabled={busy || (!!saved && !dirty)} onClick={saveDraft}>
        <Save />{tr("template-workspace-save")}
      </Button>
      <Button disabled={busy || !ready} onClick={() => void publishGuard(null, openReview)}>{tr("template-workspace-review")}</Button>
    </div>
    {canChooseScope && <TemplateScopeSetting profile={profile} profileLocal={profileLocal} disabled={busy} onChange={switchScope} />}
    {!profileAccess && !active && <div className="flex flex-wrap gap-2">
      <Button variant={creating ? "default" : "outline"} disabled={busy || creating}
        onClick={() => setDraft({ ...draft, createTable: draft.base ? draft.root : name })}>{tr("text-template-create-tables")}</Button>
      <Button variant={!creating && !manualMapping ? "default" : "outline"} disabled={busy}
        onClick={() => { setManualMapping(false); setDraft({ ...draft, createTable: null }); }}>{tr("text-template-existing")}</Button>
      {matched && !creating && <Button variant={manualMapping ? "default" : "outline"} disabled={busy}
        onClick={() => setManualMapping(true)}>{tr("documents-map-fields")}</Button>}
    </div>}
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 basis-52 space-y-1">
        <Label htmlFor="invoice-template-name">{tr("invoice-template-name-placeholder")}</Label>
        <Input id="invoice-template-name" value={draft.name} disabled={busy} readOnly={!!draft.base}
          onChange={event => setDraft({ ...draft, name: event.target.value })} />
      </div>
      <div className="min-w-0 flex-1 basis-52 space-y-1">
        <Label htmlFor="invoice-input-table">{tr(creating ? "invoice-input-table-placeholder" : "blueprint-detail-source-table")}</Label>
        {creating || active ? <Input id="invoice-input-table" value={creating ? createTable : root} disabled={busy} readOnly={!!active}
          onChange={event => setDraft({ ...draft, createTable: event.target.value })} /> :
          <Select value={root || ""} disabled={busy} onValueChange={value => {
            setDraft({ ...draft, root: value }); setInferredRoot("");
          }}>
            <SelectTrigger id="invoice-input-table" className="w-full min-w-0 truncate"><SelectValue placeholder={tr("gui-select-table")} /></SelectTrigger>
            <SelectContent>
              {candidates.map(item => <SelectItem key={item.name} value={item.name}>{item.name}{item.issued && <> · {item.profileName}</>}</SelectItem>)}
            </SelectContent>
          </Select>}
      </div>
      <Button variant="outline" disabled={busy} onClick={() => void guard(null, replaceFile)}><FileUp />{tr("invoice-import-text-file")}</Button>
    </div>
    <div className="flex h-6 min-w-0 items-center gap-3 text-xs text-muted-foreground">
      <span className="shrink-0">{tr(saved && !dirty ? "template-workspace-saved" : "template-workspace-unsaved")}</span>
      {needsLink || problem ? <Button variant="link" size="xs" className="min-w-0 shrink justify-start text-warning-text"
        onClick={() => linkControls.current?.scrollIntoView({ block: "nearest" })}>
        <span className="truncate">{problem || tr("text-template-choose-link")}</span>
      </Button> : <span className="truncate" title={tr("template-workspace-lifetime")}>{tr("template-workspace-lifetime")}</span>}
    </div>
    {profileLocal && !canChooseScope && <p className="text-sm text-muted-foreground">{tr("profile-templates-scope", { profile })}</p>}
    {error && !stale && <ErrorAlert>{error}</ErrorAlert>}
    {blocked && <FeedbackAlert tone="warning">
      {tr("template-workspace-stale")}{" "}
      <Button size="sm" variant="outline" disabled={busy} onClick={makeCopy}>{tr("template-workspace-copy")}</Button>
    </FeedbackAlert>}
    {draft.registered && !blocked && <FeedbackAlert tone="warning">{tr("template-workspace-retry")}</FeedbackAlert>}
    {active?.lostFields && <FeedbackAlert tone="warning">
      {tr("text-template-lost-column", { name: active.templateName, fields: active.lostFields.join(", ").replaceAll("[]", "") })}
    </FeedbackAlert>}
    {creating && <FeedbackAlert tone="warning">{tr("template-workspace-create-warning")}</FeedbackAlert>}
    <TextTemplateEditor key={editorKey} value={source} profile={profile} listRows={listRows} positions={positions} values={values}
      onOutline={setOutline} tables={tables} attachment={creating ? undefined : attachment?.root_table === root ? attachment : savedTables}
      onChange={changeSource} onFieldsChange={setFields} onSampleChange={setSample} disabled={busy}
      layout={layout} onLayoutChange={update => setDraft(current => ({ ...current, layout: update(current.layout) }))}
      rootTable={creating ? undefined : root || undefined} initialRecordId={editorKey ? undefined : initialRecordId}
      allowMapping={!profileAccess} sampleOnly={creating || mapped || explicit || mappedPreview} onPreviewRecordChange={setActual} />
    {(problem || !explicit && !!matched?.lists.length) && <div ref={linkControls}>
      {problem ? <FeedbackAlert tone="warning">{problem}</FeedbackAlert> : matched && <Disclosure defaultOpen={needsLink} className="rounded-lg border">
        <DisclosureTrigger>{tr(needsLink ? "text-template-choose-link" : "text-template-existing")}</DisclosureTrigger>
        <DisclosureContent className="p-3">
          <ExistingTextTemplateTables match={matched} saved={savedTables} busy={busy} parentLinks={parentLinks}
            onLinkChange={(key, link) => setDraft({ ...draft, parentLinks: { ...parentLinks, [key]: link } })} />
        </DisclosureContent>
      </Disclosure>}
    </div>}
    <Disclosure className="rounded-lg border">
      <DisclosureTrigger>{tr("template-workspace-test-data")}</DisclosureTrigger>
      <DisclosureContent>
        <TextTemplateTestData actual={actual} outline={outline ?? { tags: [], fields: [], problem: null }} sampleJson={sample}
          listRows={listRows} positions={positions} values={values} setListRows={setListRows} setPositions={setPositions} setValues={setValues} disabled={busy} />
      </DisclosureContent>
    </Disclosure>
    <Disclosure className="rounded-lg border">
      <DisclosureTrigger>{tr("text-template-advanced")}</DisclosureTrigger>
      <DisclosureContent className="space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {editing && <Button variant="outline" disabled={busy} onClick={makeCopy}>{tr("template-workspace-copy")}</Button>}
          <Button variant="outline" disabled={busy || !source} onClick={() => void guard(null, exportSource)}>
            <FileDown />{tr("template-workspace-export")}
          </Button>
          <span className="text-sm text-muted-foreground">{tr("template-workspace-source-only")}</span>
        </div>
        <h3 className="text-sm font-medium">{tr("invoice-text-format-help")}</h3>
        <pre className="overflow-x-auto rounded-lg border p-3 text-xs">
          <code>{profileAccess ? "{{ Orders.Number }}\n{{ #items }}{{ Lines.Price }}\n{{ /items }}"
            : "Faktúra {{ cislo:10 }}\nOdberateľ: {{ adresar.Nazov }}\n{{ #polozky }}{{ nazov:20 }}{{ mnozstvo:5 }}\n{{ /polozky }}"}</code>
        </pre>
      </DisclosureContent>
    </Disclosure>
    {review && <TemplateReview name={name} profile={profile} table={table} layout={layout}
      activeVersion={active && versionLabel(active)} libraryVersion={editing && published && versionLabel(published)}
      fields={review.fields} attachment={attachment ?? savedTables} publish={!profileAccess && !draft.registered} profileLocal={profileLocal}
      version={tr(draft.registered ? "template-workspace-pending" : "invoice-mapping-new-version")}
      busy={busy} advanced={creating || explicit} onCancel={() => setReview(undefined)}>
      {creating ? <InvoiceTemplateMappingEditor
        fieldPaths={review.fields} inputTableName={table} profileName={profile} sourceTables={tables.filter(item => !item.linkOnly)}
        columnTypes={columnTypes} columnTypeGroups={columnTypeGroups} linkTargets={linkTargets} templateName={name}
        templateVersionLabel={tr("invoice-mapping-new-version")} heading={tr("text-template-create-tables")}
        submitLabel={tr(draft.registered ? "invoice-apply-mapping" : "invoice-publish-and-apply")}
        moduleMapping={moduleMapping} busy={busy || !ready} onSubmit={publish}
        linkChoices={{ choices: draft.linkModes, onChange: (id, value) => setDraft(current => ({ ...current, linkModes: { ...current.linkModes, [id]: value } })) }}
      /> : explicit ? <ExistingTemplateMapping
        fields={mapping.fields} tables={tables} profile={profile} suggestedRoot={table}
        saved={savedTables ?? active?.generatedTables ?? { root_table: table, lists: [] }} savedFields={active?.customFields} busy={busy || !ready} onSubmit={publish}
        submitLabel={tr(draft.registered ? "invoice-enable-for-profile" : "invoice-publish-template")}
      /> : <Button disabled={busy || !ready} onClick={() => void publish({ tables: [], fieldBindings: [], existingTables: attachment })}>
        {tr(profileAccess ? "text-template-save" : draft.registered ? "invoice-enable-for-profile" : "invoice-publish-template")}
      </Button>}
    </TemplateReview>}
  </div>;
}
