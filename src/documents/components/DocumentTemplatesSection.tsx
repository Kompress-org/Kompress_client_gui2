import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { useAuth } from "@/auth/store";
import type { ProfileTemplateAccess } from "@/auth/authz";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import { copyTextDraft, templateDrafts, templateMappingKey, textDraft, type PrivateTemplateDraft } from "@/documents/lib/templateDraft";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT, type TextTemplateAttachment } from "@/documents/api";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { tablesApi } from "@/tables/api";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { moduleAllowsFieldType, moduleScope } from "@/modules/shared/modules";
import { useEnabledModules, useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { linkTargetsFromCatalog } from "@/tables/lib/linkProjections";
import { CheckCircle2, ChevronLeft } from "lucide-react";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { matchTextTemplateTables, startTable, textTemplateAttachment } from "@/documents/lib/invoiceHydration";
import { closingPostings, invoiceTemplatesFromResponse, mappingFields, namedTemplate, profileTemplateActions, profileTemplateSources, sameTemplateHeads, templateAccess, templateHandoff, templateHeads, templateSetup, templatesInScope, unboundFields, type InvoiceTemplateSummary, type PostingChoice } from "@/documents/lib/invoiceTemplates";
import { currentGeneration, isCurrentGeneration, isSwitching } from "@/connection_management/context";
import { activateDocumentTemplate } from "@/documents/lib/templateActivation";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { TemplateLibrary, versionLabel } from "./TemplateLibrary";
import { TemplateReview } from "./TemplateReview";
import { deleteAfterReview, profileOutside, templateDeletionReview } from "../lib/templateDeletion";
import { TemplateDeletionDetails } from "./TemplateDeletionReview";
import { TextTemplateWorkspace } from "./TextTemplateWorkspace";
import { ExistingTemplateMapping, ExistingTextTemplateTables } from "./TextTemplateTables";
import { templateSourceTables } from "../add_template/sourceTables";
import { InvoiceTemplateMappingEditor } from "@/documents/components/InvoiceTemplateMappingEditor";
import type { InvoiceSourceTable } from "@/documents/components/InvoiceTemplateMappingEditor";
import type { ApplyInvoiceTemplateMapping } from "@/documents/lib/invoiceTemplateMapping";
import { invoiceTables, type InvoiceTables } from "@/modules/einvoicing/printed/tables";
import { requestConfirm, requestInteractionDialog } from "@/shared/utils/confirmService";
import { MessageDialog } from "@/shared/layout/MessageDialog";

const TYPE_DISPLAY_ORDER = [
  "text", "boolean", "money", "account", "accounting",
  "int", "bigint", "numeric", "temporal", "duration", "period", "phone",
  "iban", "email_address", "credit_card", "gtin", "link", "from",
];
const ACCOUNTING_TYPES = ["account", "accounting", "account_group", "account_balance_side", "account_statement_class", "account_currency", "account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss", "account_revaluation_policy", "account_revaluation_source", "account_revaluation_period", "accounting_payment_method"];

export type TemplateLeaveRef = RefObject<((leave: () => void) => void) | null>;

export function DocumentTemplatesSection({ beforeLeave, handoff, access, onAdd }: {
  beforeLeave: TemplateLeaveRef;
  handoff?: URLSearchParams;
  access: ProfileTemplateAccess;
  /** Opens the form for a file, with a template for a new version of it. */
  onAdd: (template?: InvoiceTemplateSummary) => void;
}) {
  const [mode, setMode] = useState<"library" | "published">("library");
  const [text, setText] = useState<{ draft: PrivateTemplateDraft; recordId?: string }>();
  const textLeave = useRef<TemplateLeaveRef["current"]>(null);
  const handoffUsed = useRef(false);
  const [tablesReady, setTablesReady] = useState(false);
  const [catalogueReady, setCatalogueReady] = useState(false);
  const [review, setReview] = useState<ApplyInvoiceTemplateMapping>();
  const [, refreshDrafts] = useState(0);
  const ws = useWorkspace();
  const profile = ws.selectedProfile;
  const permissions = useAuth(auth => auth.permissions);
  const creator = access === "creator";
  const session = useWorkspaceSession();
  const modules = useModuleConfiguration(moduleScope(profile));
  const enabledModules = useEnabledModules(profile);
  // Not everyone who manages tables can read the module configuration.
  const documentsEnabled = (creator || !modules.canInspect ? enabledModules : modules.configuration?.effective_modules)?.includes("documents");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [postingTables, setPostingTables] = useState<Parameters<typeof closingPostings>[0]>([]);
  const [columnTypes, setColumnTypes] = useState<string[]>([]);
  const [columnTypeMeta, setColumnTypeMeta] = useState<Record<string, any>>({});
  const [columnTypeGroups, setColumnTypeGroups] = useState<Record<string, string[]>>({});
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [tableRevision, setTableRevision] = useState(0);
  const [invoiceLoadError, setInvoiceLoadError] = useState("");
  // Names also go on through the tables of modules. New tables are mapped to the profile's own.
  const [libraryTables, setLibraryTables] = useState<InvoiceSourceTable[]>([]);
  const [profileTables, setProfileTables] = useState<InvoiceSourceTable[]>([]);
  const linkedTables = creator ? profileTables : libraryTables;
  const invoiceSourceTables = useMemo(() => linkedTables.filter((table) => !table.linkOnly), [linkedTables]);
  const [setup, setSetup] = useState<"create" | "attach" | "map">("create");
  const [templateSetupSuccess, setTemplateSetupSuccess] = useState<{ name: string; table: string } | null>(null);
  const [templateCatalogue, setTemplateCatalogue] = useState<InvoiceTemplateSummary[]>([]);
  const [templateCatalogueLoading, setTemplateCatalogueLoading] = useState(false);
  const [selectedCatalogueTemplateId, setSelectedCatalogueTemplateId] = useState("");
  const [installed, setInstalled] = useState<InvoiceTemplateSummary[]>([]);
  const enabledTemplates = useMemo(() => templatesInScope(installed, creator), [installed, creator]);
  const [templateCatalogueError, setTemplateCatalogueError] = useState("");
  const [templateMapping, setTemplateMapping] = useState<{ fieldPaths: string[]; templateVersionId: string; versionLabel: string; templateName: string; inputTableName: string } | null>(null);

  const visibleColumnTypes = useMemo(() => columnTypes.filter((type) => {
    const members = columnTypeGroups[type] ?? [];
    const allowed = (member: string) => moduleAllowsFieldType(modules.configuration, member);
    return members.length ? members.some(allowed) : allowed(type);
  }), [columnTypeGroups, columnTypes, modules.configuration]);
  const selectedCatalogueTemplate = selectedCatalogueTemplateId
    ? templateCatalogue.find(item => item.templateId === selectedCatalogueTemplateId) ?? enabledTemplates.find(item => item.templateId === selectedCatalogueTemplateId)
    : undefined;
  const page = useMemo(() => ({ active: true }), [session, profile, documentsEnabled]);
  useEffect(() => {
    page.active = true;
    return () => { page.active = false; };
  }, [page]);
  const activationBusy = busy || templateCatalogueLoading || !catalogueReady || !tablesReady;
  const deleteBusy = busy || templateCatalogueLoading || !catalogueReady || !session || !documentsEnabled;
  const selectedEnabled = selectedCatalogueTemplate && enabledTemplates.find(item => item.templateId === selectedCatalogueTemplate.templateId);
  const replacement = selectedEnabled && selectedCatalogueTemplate?.templateVersionId !== selectedEnabled.templateVersionId
    ? selectedCatalogueTemplate : undefined;
  const replacementMissing = selectedEnabled && replacement ? unboundFields(replacement.fieldPaths, selectedEnabled) : [];
  const catalogueMatch = useMemo(() => templateMapping
    ? matchTextTemplateTables(templateMapping.fieldPaths, profile, linkedTables) : null,
    [templateMapping, profile, linkedTables]);
  const mapping = mappingFields(templateMapping?.fieldPaths ?? [], selectedEnabled);
  const [mappingDirty, setMappingDirty] = useState(false);
  const [parentLinks, setParentLinks] = useState<Record<string, string>>({});
  const [closingDirty, setClosingDirty] = useState(false);
  const tablesDirty = mappingDirty || Object.keys(parentLinks).length > 0;
  const dirty = tablesDirty || closingDirty;
  const draftName = selectedCatalogueTemplate?.templateName || tr("nav-new-document-template");
  const discardDescription = dirty ? tr("template-draft-discard", { name: draftName, profile }) : undefined;
  const guard = useActionGuard(session, profile, mode, documentsEnabled, selectedCatalogueTemplate, templateMapping, mappingDirty, parentLinks, closingDirty, selectedEnabled);
  const guardRemoval = useGuardedAction(session, profile, access, ws.schemaRevision, mode, text, documentsEnabled, templateCatalogue, installed, templateCatalogueLoading);
  const guardActivation = useGuardedAction(
    session, profile, mode, documentsEnabled, selectedCatalogueTemplate, enabledTemplates, templateMapping, linkedTables,
    templateCatalogueLoading, setup, catalogueMatch, parentLinks, review, closingDirty, access,
  );

  function leaveDraft(leave: () => void) {
    if (text) return textLeave.current?.(leave);
    if (busy) return;
    void guard(async (isCurrent) => {
      if (await confirmUnsavedChanges(dirty, discardDescription) && isCurrent()) leave();
    });
  }
  useImperativeHandle(beforeLeave, () => leaveDraft);

  function backToLibrary() {
    setText(undefined); setMode("library"); setSelectedCatalogueTemplateId("");
    setTemplateMapping(null); setMappingDirty(false); setParentLinks({}); setReview(undefined);
    setError(""); setOk("");
  }

  function openTemplate(template: InvoiceTemplateSummary, action: "edit" | "copy" | "manage", recordId?: string) {
    const local = !!template.profileLocal;
    const own = templateAccess(access, local);
    if (own) {
      if (action === "manage" || (action === "copy" && template.format !== "text")) return;
      if (action === "edit" && !profileTemplateActions(own, template).canEdit) return;
    }
    setError(""); setOk("");
    const enabled = templatesInScope(installed, local);
    const active = namedTemplate(enabled, template.templateName);
    const conflict = namedTemplate(templatesInScope(installed, !local), template.templateName) ?? (active?.templateId !== template.templateId ? active : undefined);
    if (action !== "copy" && conflict) {
      setError(tr("text-template-name-used", { name: template.templateName, table: conflict.inputTableName }));
      return;
    }
    if (action === "manage") {
      // The names in the template say which tables it reads, so there is nothing to fill in.
      const match = active ? undefined : matchTextTemplateTables(template.fieldPaths, profile, linkedTables);
      const tables = match?.kind === "existing" ? textTemplateAttachment(match, {}) : undefined;
      if (tables) {
        void guardActivation(null, isCurrent => enableTemplate(template, tables, isCurrent));
        return;
      }
      setSelectedCatalogueTemplateId(template.templateId);
      if (!active || unboundFields(template.fieldPaths, active).length) {
        setTemplateMapping({ fieldPaths: template.fieldPaths, templateVersionId: template.templateVersionId, versionLabel: versionLabel(template),
          templateName: template.templateName, inputTableName: template.inputTableName });
        setSetup(active ? "map" : templateSetup(template.fieldPaths, template.inputTableName, profile, linkedTables).kind);
      }
      setMode("published");
    } else if (template.format === "text") {
      const draft = textDraft(DEFAULT_TEXT_PDF_LAYOUT, template, templateHeads(template.templateName, local ? [] : templateCatalogue, enabled, template.format));
      setText({ draft: action === "copy" ? copyTextDraft(draft, [...templateCatalogue, ...installed], template.existingTables) : draft, recordId });
    } else onAdd(template);
  }

  useEffect(() => {
    if (handoffUsed.current || !handoff?.has("editTemplate") || !tablesReady || !catalogueReady || !session?.isCurrent()) return;
    handoffUsed.current = true;
    const target = templateHandoff(handoff, profile, enabledTemplates, linkedTables);
    if (target) openTemplate(target.template, "edit", normalizeRecordId(target.invoice) ?? undefined);
    else setError(tr("template-workspace-handoff-error"));
  }, [handoff, tablesReady, catalogueReady, session, profile, enabledTemplates, linkedTables]);

  function onLinkChange(key: string, link: string) {
    setParentLinks(current => ({ ...current, [key]: link }));
  }

  async function loadInvoiceCatalogue() {
    setCatalogueReady(false);
    if (!profile || !documentsEnabled || !session) {
      setTemplateCatalogue([]);
      setInstalled([]);
      setTemplateCatalogueLoading(false);
      return;
    }
    const current = () => page.active && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    setTemplateCatalogueLoading(true);
    setTemplateCatalogueError("");
    try {
      const [catalogue, enabled] = await Promise.all([
        creator ? [] : Promise.all([documentsApi.listDocumentTemplates("typst"), documentsApi.listDocumentTemplates("text")]),
        documentsApi.listEnabledDocumentTemplates(profile),
      ]);
      if (!current()) return;
      const available = catalogue.flatMap(invoiceTemplatesFromResponse);
      const inProfile = invoiceTemplatesFromResponse(enabled);
      setTemplateCatalogue(available);
      setCatalogueReady(true);
      setInstalled(inProfile);
    } catch (cause: any) {
      if (current()) setTemplateCatalogueError(translateError(cause));
    } finally {
      if (current()) setTemplateCatalogueLoading(false);
    }
  }

  async function switchSetup(next: typeof setup, current: () => boolean) {
    if (next === setup || !await confirmUnsavedChanges(tablesDirty, discardDescription) || !current()) return;
    setParentLinks({}); setMappingDirty(false); setReview(undefined); setSetup(next);
  }

  async function reviewMapping(mapping: ApplyInvoiceTemplateMapping) {
    setReview(mapping);
  }

  async function enableTemplate(template: InvoiceTemplateSummary, existingTables: TextTemplateAttachment, isCurrent: () => boolean) {
    const current = () => isCurrent() && !!session?.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    if (activationBusy || !current()) return;
    setBusy(true); setError(""); setOk("");
    try {
      const response = await documentsApi.applyInvoiceTemplateTable(profile, template.templateName, template.templateVersionId, [], [], { existingTables });
      if (!response.success) throw new Error(tr("msg-the-template-was-refused"));
      session?.invalidateAll();
      useWorkspace.getState().bumpSchemaRevision();
      if (current()) await published(template.templateName, existingTables.root_table, false);
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { if (page.active) setBusy(false); }
  }

  async function applyTemplate(mapping: ApplyInvoiceTemplateMapping, isCurrent: () => boolean) {
    if (!profile || !session?.isCurrent()) throw new Error(tr("error-profile-required"));
    const target = selectedCatalogueTemplate;
    if (activationBusy || !target) return;
    const generation = currentGeneration();
    const sessionCurrent = () => session?.isCurrent() === true && isCurrentGeneration(generation);
    const profileCurrent = () => sessionCurrent() && !isSwitching() && useWorkspace.getState().selectedProfile === profile;
    const current = () => isCurrent() && profileCurrent();
    if (!current()) return;
    if (templateMapping && templateMapping.templateVersionId !== target.templateVersionId) throw new Error(tr("template-workspace-review-again"));
    const base = templateHeads(target.templateName, templateCatalogue, enabledTemplates, target.format);
    setBusy(true); setError(""); setOk("");
    try {
      const response = await activateDocumentTemplate(tr, {
        profile, name: target.templateName, versionId: target.templateVersionId,
        version: versionLabel(target),
        tables: mapping.tables.map(table => table.definition.table_name),
        attachment: mapping.existingTables ?? selectedEnabled?.existingTables,
        replacing: !!selectedEnabled,
        current, profileCurrent, sessionCurrent,
        verify: async () => {
          const [library, inProfile] = await Promise.all([
            documentsApi.listDocumentTemplates(target.format, target.templateName),
            documentsApi.listEnabledDocumentTemplates(profile),
          ]);
          const latest = templateHeads(target.templateName, invoiceTemplatesFromResponse(library), invoiceTemplatesFromResponse(inProfile));
          if (!sameTemplateHeads(base, latest)) throw new Error(tr("template-workspace-stale"));
        },
        invalidate: () => {
          session?.invalidateAll();
          useWorkspace.getState().bumpSchemaRevision();
        },
        apply: id => documentsApi.applyInvoiceTemplateTable(profile, target.templateName, id, mapping.tables, mapping.fieldBindings,
          { existingTables: mapping.existingTables }),
      });
      if (response === null || !current()) return;
      if (!response.success) throw new Error(tr("msg-the-template-was-refused"));
      const root = (response.tables ?? []).find((generated: any) => !(generated.collection_path ?? generated.collectionPath));
      const rootTable = root?.table_name ?? root?.tableName ?? mapping.existingTables?.root_table ?? target.inputTableName;
      await published(target.templateName, rootTable, mapping.tables.length > 0);
    } catch (cause: any) {
      if (current()) throw new Error(translateError(cause));
    } finally {
      if (page.active) setBusy(false);
    }
  }

  async function published(name: string, root: string, created: boolean, local = false) {
    backToLibrary();
    if (created) {
      setTemplateSetupSuccess({ name, table: root });
      setTableRevision(value => value + 1);
      ws.setSelectedTable(root, profile);
    } else {
      setOk(tr(local ? "profile-templates-saved" : "template-workspace-published", { name, profile }));
    }
    await loadInvoiceCatalogue();
  }

  function deleteTemplate(template: InvoiceTemplateSummary) {
    if (deleteBusy || !session) return;
    const name = template.templateName;
    const local = !!template.profileLocal;
    const own = templateAccess(access, local);
    const active = templatesInScope(installed, local).find(item => item.templateId === template.templateId);
    if (own ? active !== template || !profileTemplateActions(own, template).canDelete
      : !templateCatalogue.includes(template) && active !== template) return;
    const reviewProfile = local ? profile : undefined;
    void guardRemoval(null, async isCurrent => {
      const current = () => isCurrent() && session.isCurrent() && useWorkspace.getState().selectedProfile === profile;
      if (!current()) return;
      setBusy(true); setError(""); setOk("");
      try {
        const approved = await deleteAfterReview(current,
          async () => {
            const plan = templateDeletionReview(await documentsApi.reviewDocumentTemplateDeletion(template.templateVersionId, reviewProfile), reviewProfile);
            const active = useWorkspace.getState().selectedProfile;
            const outside = profileOutside(plan, name => inActiveProfile(name, active));
            if (outside) throw { i18n_key: active ? "profile-scope-outside" : "profile-scope-none", args: { profile: outside, active } };
            return plan;
          },
          (plan, changed) => {
            const label = tr(plan.deleting.length ? "template-workspace-delete-tables" : "template-workspace-delete");
            return requestConfirm({
              title: label + " · " + versionLabel(template),
              description: local ? tr("profile-templates-delete-confirm", { name, profile })
                : tr(plan.deleting.length ? "template-workspace-delete-tables-confirm" : "template-workspace-delete-confirm", { name }),
              children: <>
                {changed && <FeedbackAlert tone="warning">{tr("template-workspace-delete-changed")}</FeedbackAlert>}
                <TemplateDeletionDetails plan={plan} />
              </>,
              cancelLabel: tr("template-workspace-keep"), confirmLabel: label, destructive: true,
            });
          },
          plan => local ? documentsApi.deleteProfileDocumentTemplate(profile, template.templateVersionId, plan.retained, plan.previewSnapshotIds)
            : documentsApi.deleteDocumentTemplate(template.templateVersionId, plan.deleting, plan.retained),
        );
        if (!approved) return;
        const changedTables = approved.deleting.length > 0 || approved.retained.length > 0;
        const refreshPage = current();
        if (session.isCurrent()) {
          if (changedTables) {
            session.invalidateAll();
            const workspace = useWorkspace.getState();
            workspace.bumpSchemaRevision();
            if (approved.deleting.some(table => table.profile_name === workspace.selectedProfileForTable && table.table_name === workspace.selectedTable)) {
              workspace.setSelectedTable("", "");
            }
          } else session.invalidateCounts();
        }
        if (!refreshPage) return;
        if (changedTables) setTableRevision(value => value + 1);
        if (active) setInstalled(items => items.filter(item => item !== active));
        if (!local) setTemplateCatalogue(items => items.filter(item => item.templateVersionId !== template.templateVersionId));
        setOk(local ? tr("profile-templates-deleted", { name, profile }) : tr("template-workspace-deleted", { name }));
      } catch (cause) {
        if (!current()) return;
        await requestInteractionDialog({
          title: tr("template-workspace-delete-blocked", { name }), body: translateRefusal(cause), tone: "warning",
          buttons: [{ id: "close", label: tr("import-progress-done-close") }],
        });
        if (!current()) return;
      } finally {
        if (page.active) setBusy(false);
      }
      await loadInvoiceCatalogue();
    });
  }

  async function detachTemplate(template: InvoiceTemplateSummary, isCurrent: () => boolean) {
    const local = !!template.profileLocal;
    const own = templateAccess(access, local);
    if (own && (deleteBusy || !installed.includes(template) || !profileTemplateActions(own, template).canDetach)) return;
    const title = tr("text-template-detach");
    const description = local ? tr("profile-templates-detach-confirm", { name: template.templateName, profile })
      : tr("text-template-detach-confirm", { name: template.templateName, table: template.inputTableName })
        + (template.issueClosure ? " " + tr("text-template-detach-closing") : "")
        + (closingDirty ? " " + discardDescription : "");
    if (!await requestConfirm({ title, description, confirmLabel: title, cancelLabel: local ? tr("template-workspace-keep") : undefined })
      || !isCurrent() || !session?.isCurrent() || isSwitching() || useWorkspace.getState().selectedProfile !== profile) return;
    setBusy(true); setError(""); setOk("");
    try {
      const result = await documentsApi.applyInvoiceTemplateTable(profile, template.templateName, template.templateVersionId, [], [], { detach: true });
      if (!session.isCurrent() || !isCurrent()) return;
      if (!result.success) throw new Error(tr("msg-the-template-was-refused"));
      session?.invalidateAll();
      useWorkspace.getState().bumpSchemaRevision();
      if (!local) backToLibrary();
      else {
        setInstalled(items => items.filter(item => item !== template));
        setTableRevision(value => value + 1);
      }
      await loadInvoiceCatalogue();
      if (page.active) setOk(tr("text-template-detached", { name: template.templateName, table: template.inputTableName }));
    } catch (cause) {
      if (session.isCurrent() && isCurrent()) setError(translateRefusal(cause));
    } finally { if (page.active) setBusy(false); }
  }

  useEffect(() => {
    if (!profile || !session) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && session.isCurrent();
    setTablesReady(false); setBusy(true); setError(""); setInvoiceLoadError("");
    // Other tables stay available without the invoices.
    const invoices = creator ? undefined : session.profileTree.fetch({ force: tableRevision > 0 }).then(invoiceTables).catch((cause): InvoiceTables => {
      if (isCurrent()) setInvoiceLoadError(translateError(cause));
      return { profile: "", main: [], lists: [] };
    });
    void Promise.all([session.profileDetails(profile).fetch({ force: tableRevision > 0 }), creator ? [] : tablesApi.listColumnTypes(),
      session.tableCatalog(profile).fetch(), invoices]).then(([details, types, catalog, issued]) => {
      if (!isCurrent()) return;
      const tables = templateSourceTables(details, profile, issued);
      // Templates of the profile start only from its own tables, never from a shared invoice.
      setProfileTables(profileTemplateSources(profile, permissions, tables.map(table => ({ ...table, issued: undefined })), catalog));
      if (creator) {
        setTablesReady(true);
        return;
      }
      const typeList: any[] = types.column_types ?? types.columnTypes ?? types ?? [];
      const typeMeta: Record<string, any> = {};
      const typeGroups: Record<string, string[]> = {};
      const offeredTypes = new Set<string>();
      typeList.forEach((candidate: any) => {
        const name = String(candidate?.name ?? candidate ?? "").trim().toLowerCase();
        if (!name) return;
        const meta = typeof candidate === "object" ? candidate : {};
        typeMeta[name] = meta;
        if (meta.declarable === false || meta.creation_only || meta.creationOnly) return;
        const catalogGroup = String(meta.group ?? "").trim().toLowerCase();
        const group = ACCOUNTING_TYPES.includes(name) ? "accounting" : catalogGroup;
        offeredTypes.add(group || name);
        if (group) typeGroups[group] = [...(typeGroups[group] ?? []), name];
      });
      offeredTypes.add("from");
      if (typeGroups.accounting) typeGroups.accounting.sort((left, right) => ACCOUNTING_TYPES.indexOf(left) - ACCOUNTING_TYPES.indexOf(right));
      const sortedTypes = Array.from(offeredTypes).sort((left, right) => {
        const leftIndex = TYPE_DISPLAY_ORDER.indexOf(left);
        const rightIndex = TYPE_DISPLAY_ORDER.indexOf(right);
        if (leftIndex === -1 && rightIndex === -1) return left.localeCompare(right);
        if (leftIndex === -1) return 1;
        if (rightIndex === -1) return -1;
        return leftIndex - rightIndex;
      });
      setColumnTypes(sortedTypes.length ? sortedTypes : ["text", "int", "numeric", "temporal", "boolean", "money", "link"]);
      setColumnTypeMeta(typeMeta);
      setColumnTypeGroups(typeGroups);
      setLinkTargets(linkTargetsFromCatalog(catalog, "", false));
      setPostingTables((details.tables ?? []).map((candidate) => ({ ...candidate, columns: candidate.columns ?? [] })));
      setLibraryTables(tables);
      setTablesReady(true);
    }).catch((cause: any) => {
      if (isCurrent()) setError(translateError(cause));
    }).finally(() => {
      if (isCurrent()) setBusy(false);
    });
    return () => { cancelled = true; };
  }, [session, profile, tableRevision, permissions, creator]);

  useEffect(() => {
    void loadInvoiceCatalogue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, documentsEnabled, session, page]);

  const retryTables = (
    <Button type="button" className="ml-2" variant="outline" disabled={busy} onClick={() => setTableRevision(value => value + 1)}>
      {tr("common-retry")}
    </Button>
  );

  const moduleMapping = { modules: modules.configuration?.modules.filter(module => modules.configuration!.effective_modules.includes(module.id)) ?? [], columnTypes: columnTypeMeta };
  if (text && session) return <TextTemplateWorkspace initial={text.draft} initialRecordId={text.recordId} beforeLeave={textLeave} access={access}
    session={session} profile={profile} libraryTables={libraryTables} profileTables={profileTables} library={templateCatalogue} installed={installed}
    moduleMapping={moduleMapping} columnTypes={visibleColumnTypes} columnTypeGroups={columnTypeGroups} linkTargets={linkTargets}
    canPublish={!!documentsEnabled && !activationBusy} onClose={backToLibrary} onPublished={published} />;

  return (
    <div className="space-y-4" data-dirty={dirty || undefined} data-unsaved-description={discardDescription}>
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {invoiceLoadError && (
        <ErrorAlert>
          {tr("invoice-tables-load-error")} {invoiceLoadError}
          {retryTables}
        </ErrorAlert>
      )}
      {ok && (
        <FeedbackAlert tone="success" descriptionClassName="whitespace-pre-wrap">{ok}</FeedbackAlert>
      )}
      {templateCatalogueError && <ErrorAlert>{templateCatalogueError}</ErrorAlert>}
      {!documentsEnabled && !modules.loading && <FeedbackAlert tone="warning">{modules.error || tr("invoice-document-module-required")}</FeedbackAlert>}
      {!tablesReady && !busy && retryTables}
      {mode === "library" ? <TemplateLibrary profile={profile} catalogue={templateCatalogue} installed={installed} access={access}
        drafts={session && documentsEnabled ? templateDrafts(session, profile, access).list() : []}
        busy={activationBusy || !session || !documentsEnabled} loading={templateCatalogueLoading || modules.loading}
        canRefresh={!busy && !!session && !!documentsEnabled} onRefresh={loadInvoiceCatalogue} onOpen={openTemplate}
        onDelete={deleteTemplate} deleteBusy={deleteBusy}
        onDetach={template => void guardRemoval(null, current => detachTemplate(template, current))}
        onNew={() => setText({ draft: textDraft(DEFAULT_TEXT_PDF_LAYOUT) })}
        onAdd={() => onAdd()}
        onResume={draft => setText({ draft })}
        onDiscard={draft => void guard(async current => {
          if (!await requestConfirm({ title: tr("template-workspace-discard"), description: draft.name || tr("nav-new-document-template"),
            confirmLabel: tr("common-discard"), destructive: true }) || !current() || !session?.isCurrent()) return;
          templateDrafts(session, profile, access).discard(draft.id);
          refreshDrafts(value => value + 1);
        })} /> : <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{selectedCatalogueTemplate?.templateName}</CardTitle>
            <Button variant="outline" disabled={busy} onClick={() => leaveDraft(backToLibrary)}><ChevronLeft />{tr("nav-document-templates")}</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <section className="space-y-3 rounded-lg border bg-muted p-4 max-sm:p-3">
            <div className="flex flex-wrap items-center gap-2">
              {selectedEnabled && <>
                <Button variant="outline" disabled={busy} onClick={() => void guard(isCurrent => detachTemplate(selectedEnabled, isCurrent))}>
                  {tr("text-template-detach")}
                </Button>
                {replacement && !replacementMissing.length && <Button variant="outline" disabled={activationBusy || closingDirty}
                  onClick={() => setReview({ tables: [], fieldBindings: [] })}>{tr("invoice-use-layout")}</Button>}
              </>}
            </div>
            {/* The page eFaktúra closes a shared invoice by itself. */}
            {selectedEnabled && !startTable(linkedTables, selectedEnabled.inputTableName, profile)?.issued && <ClosingRule key={JSON.stringify([profile, selectedEnabled.templateName, selectedEnabled.inputTableName, selectedEnabled.issueClosure, postingTables.length])}
              onDirtyChange={setClosingDirty}
              template={selectedEnabled} busy={busy} choices={closingPostings(postingTables, selectedEnabled.inputTableName)}
              save={async rule => {
                if (!profile || !session?.isCurrent() || isSwitching()) return;
                setBusy(true); setError(""); setOk("");
                try {
                  const result = await documentsApi.applyInvoiceTemplateTable(profile, selectedEnabled.templateName, selectedEnabled.templateVersionId, [], [], { issueClosure: rule });
                  if (!session.isCurrent() || !page.active) return;
                  if (!result.success) throw new Error(tr("msg-the-template-was-refused"));
                  session?.invalidateAll();
                  useWorkspace.getState().bumpSchemaRevision();
                  await loadInvoiceCatalogue();
                  setOk(tr("documents-close-saved"));
                } catch (cause) { setError(translateError(cause)); } finally { setBusy(false); }
              }} />}
            {selectedCatalogueTemplate && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant={selectedEnabled ? "default" : "outline"}>
                  {selectedEnabled ? tr("invoice-template-enabled") : tr("invoice-template-not-enabled")}
                </Badge>
                <Badge variant="outline">
                  {selectedCatalogueTemplate.compilerVersion || tr("invoice-compiler-unspecified")}
                </Badge>
                {selectedCatalogueTemplate.sourceSha256 && (
                  <Badge variant="outline">
                    {"SHA-256 "}
                    {selectedCatalogueTemplate.sourceSha256.slice(0, 12)}
                    …
                  </Badge>
                )}
                {selectedCatalogueTemplate.createdAt && (
                  <span className="self-center text-muted-foreground">
                    {formatLocalDateTime(selectedCatalogueTemplate.createdAt, "minute")}
                  </span>
                )}
              </div>
            )}
            {replacement && selectedEnabled && <Disclosure className="rounded-md border bg-background p-2 text-xs">
              <DisclosureTrigger>{tr("template-workspace-active")} · {versionLabel(selectedEnabled)}</DisclosureTrigger>
              <DisclosureContent>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words"><code>{selectedEnabled.sourceCode}</code></pre>
              </DisclosureContent>
            </Disclosure>}
            {selectedCatalogueTemplate && (
              <Disclosure className="rounded-md border bg-background p-2 text-xs">
                <DisclosureTrigger className="cursor-pointer font-medium">
                  {tr("invoice-current-published-source", { version: versionLabel(selectedCatalogueTemplate) })}
                </DisclosureTrigger><DisclosureContent>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words">
                  <code>{selectedCatalogueTemplate.sourceCode}</code>
                </pre>
              </DisclosureContent></Disclosure>
            )}
          </section>
        </CardContent>
      </Card>}
      {templateMapping && <fieldset className="min-w-0 space-y-3" disabled={busy || closingDirty}>
        {!selectedEnabled && <div className="flex flex-wrap gap-2">
          <Button variant={setup === "create" ? "default" : "outline"} onClick={() => void guard(current => switchSetup("create", current))}>
            {tr("text-template-create-tables")}
          </Button>
          {catalogueMatch?.kind === "existing" && <Button variant={setup === "attach" ? "default" : "outline"}
            onClick={() => void guard(current => switchSetup("attach", current))}>{tr("text-template-existing")}</Button>}
          <Button variant={setup === "map" ? "default" : "outline"} onClick={() => void guard(current => switchSetup("map", current))}>
            {tr(catalogueMatch?.kind === "existing" ? "documents-map-fields" : "text-template-existing")}
          </Button>
        </div>}
        {mapping.unsupported.length ? <FeedbackAlert tone="warning">
          {tr("invoice-template-fields-unbound", { fields: mapping.unsupported.join(", ") })}
        </FeedbackAlert> : setup === "attach" && catalogueMatch?.kind === "existing" ? <ExistingTextTemplateTables
          parentLinks={parentLinks} onLinkChange={onLinkChange}
          match={catalogueMatch} busy={activationBusy} onSubmit={reviewMapping} />
        : setup !== "create" ? <ExistingTemplateMapping key={templateMappingKey(templateMapping)}
          fields={mapping.fields} tables={linkedTables} profile={profile} suggestedRoot={templateMapping.inputTableName}
          saved={selectedEnabled?.existingTables ?? selectedEnabled?.generatedTables} savedFields={selectedEnabled?.customFields}
          onDirtyChange={setMappingDirty} busy={activationBusy || closingDirty}
          submitLabel={tr("template-workspace-review")} onSubmit={reviewMapping} />
        : <InvoiceTemplateMappingEditor
          key={templateMappingKey(templateMapping)}
          onDirtyChange={setMappingDirty}
          allowRootChange
          profileName={profile}
          templateName={templateMapping.templateName}
          inputTableName={templateMapping.inputTableName}
          templateVersionLabel={templateMapping.versionLabel}
          heading={tr("invoice-mapping-heading")}
          fieldPaths={templateMapping.fieldPaths}
          columnTypes={visibleColumnTypes}
          moduleMapping={moduleMapping}
          columnTypeGroups={columnTypeGroups}
          linkTargets={linkTargets}
          sourceTables={invoiceSourceTables}
          busy={activationBusy}
          submitLabel={tr("template-workspace-review")}
          onSubmit={reviewMapping}
        />}
      </fieldset>}
      {review && selectedCatalogueTemplate && <TemplateReview name={selectedCatalogueTemplate.templateName} profile={profile}
        table={review.existingTables?.root_table ?? review.tables[0]?.definition.table_name ?? selectedEnabled?.inputTableName ?? selectedCatalogueTemplate.inputTableName} fields={selectedCatalogueTemplate.fieldPaths}
        layout={selectedCatalogueTemplate.format === "text" ? selectedCatalogueTemplate.pdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT : undefined}
        attachment={review.existingTables ?? selectedEnabled?.existingTables} version={versionLabel(selectedCatalogueTemplate)}
        publish={false} busy={busy} error={error} onCancel={() => setReview(undefined)}>
        <Button disabled={activationBusy} onClick={() => void guardActivation(null, current => applyTemplate(review, current))
          .catch(cause => setError(translateError(cause)))}>{tr("invoice-enable-for-profile")}</Button>
      </TemplateReview>}
      <MessageDialog
        open={templateSetupSuccess !== null}
        onOpenChange={(open) => { if (!open) setTemplateSetupSuccess(null); }}
        title={(
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-text" />
            {tr("invoice-setup-success-title")}
          </span>
        )}
        description={tr("invoice-setup-success-description", { name: templateSetupSuccess?.name ?? "", table: templateSetupSuccess?.table ?? "" })}
      />
    </div>
  );
}

function ClosingRule({ template, choices, busy, save, onDirtyChange }: {
  template: InvoiceTemplateSummary; choices: PostingChoice[]; busy: boolean;
  onDirtyChange: (dirty: boolean) => void;
  save: (rule: NonNullable<InvoiceTemplateSummary["issueClosure"]> | null) => Promise<void>;
}) {
  const saved = template.issueClosure;
  const initial = saved ? String(choices.findIndex(c =>
    c.state_column === saved.state_column && c.posting_table === saved.posting_table &&
    c.posting_column === saved.posting_column && c.link_column === saved.link_column)) : "";
  const [selected, setSelected] = useState(initial);
  const [when, setWhen] = useState(saved?.when_state ?? "");
  const [final, setFinal] = useState(saved?.final_state ?? "");
  const dirty = selected !== initial || when !== (saved?.when_state ?? "") || final !== (saved?.final_state ?? "");
  useLayoutEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const posting = selected === "" ? undefined : choices[Number(selected)];
  const valid = posting?.states.includes(when) && posting.finals.includes(final);
  return <fieldset disabled={busy} className="flex flex-wrap items-end gap-3 rounded-md border p-3 text-sm">
    <legend>{tr("documents-close-rule")}</legend>
    <label className="grid gap-1">{tr("documents-close-posting")}
      <select className="rounded border bg-background p-2" value={selected} onChange={event => {
        setSelected(event.target.value); setWhen(""); setFinal("");
      }}>
        <option value="">{tr("documents-close-none")}</option>
        {selected === "-1" && saved && <option value="-1" disabled>{saved.posting_table}.{saved.posting_column}</option>}
        {choices.map((choice, i) => <option key={i} value={String(i)}>
          {choice.posting_table}.{choice.posting_column} ({choice.link_column}) → {template.inputTableName}.{choice.state_column}
        </option>)}
      </select>
    </label>
    {posting && <>
      <label className="grid gap-1">{tr("documents-close-when")}
        <select className="rounded border bg-background p-2" value={when} onChange={event => setWhen(event.target.value)}>
          <option value="" disabled>…</option>
          {posting.states.map(value => <option key={value} value={value}>{posting.labels?.[value] ?? value}</option>)}
        </select>
      </label>
      <label className="grid gap-1">{tr("documents-close-final")}
        <select className="rounded border bg-background p-2" value={final} onChange={event => setFinal(event.target.value)}>
          <option value="" disabled>…</option>
          {posting.finals.map(value => <option key={value} value={value}>{posting.labels?.[value] ?? value}</option>)}
        </select>
      </label>
    </>}
    {choices.length === 0 && <p className="text-muted-foreground">{tr("documents-close-needs-posting", { table: template.inputTableName })}</p>}
    <Button size="sm" disabled={selected === "" ? !saved : !valid} onClick={() => void save(posting ? {
      posting_table: posting.posting_table, posting_column: posting.posting_column, link_column: posting.link_column,
      state_column: posting.state_column, when_state: when, final_state: final,
    } : null)}>{tr("common-save")}</Button>
  </fieldset>;
}
