import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import { useAuth } from "@/auth/store";
import type { ProfileTemplateAccess } from "@/auth/authz";
import { copyTextDraft, templateDrafts, textDraft, type PrivateTemplateDraft } from "@/documents/lib/templateDraft";
import { documentsApi, DEFAULT_TEXT_PDF_LAYOUT } from "@/documents/api";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { useModuleTree, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { Button } from "@/shared/ui/button";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import type { TextSourceTable } from "@/documents/lib/invoiceHydration";
import { invoiceTemplatesFromResponse, namedTemplate, profileTemplateActions, profileTemplateSources, templateAccess, templateHandoff, templateHeads, templatesInScope, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { isSwitching } from "@/connection_management/context";
import { saveTemplate } from "../add_template/saveTemplate";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { TemplateLibrary, versionLabel } from "./TemplateLibrary";
import { deleteAfterReview, profileOutside, templateDeletionReview } from "../lib/templateDeletion";
import { TemplateDeletionDetails } from "./TemplateDeletionReview";
import { TextTemplateWorkspace } from "./TextTemplateWorkspace";
import { templateSourceTables } from "../add_template/sourceTables";
import { invoiceTables, type InvoiceTables } from "@/modules/einvoicing/printed/tables";
import { requestConfirm, requestInteractionDialog } from "@/shared/utils/confirmService";

export type TemplateLeaveRef = RefObject<((leave: () => void) => void) | null>;

export function DocumentTemplatesSection({ beforeLeave, handoff, access, onForm }: {
  beforeLeave: TemplateLeaveRef;
  handoff?: URLSearchParams;
  access: ProfileTemplateAccess;
  /** Opens the form, with a template for its settings. */
  onForm: (template?: InvoiceTemplateSummary) => void;
}) {
  const [text, setText] = useState<{ draft: PrivateTemplateDraft; recordId?: string }>();
  const textLeave = useRef<TemplateLeaveRef["current"]>(null);
  const handoffUsed = useRef(false);
  const [tablesReady, setTablesReady] = useState(false);
  const [catalogueReady, setCatalogueReady] = useState(false);
  const [, refreshDrafts] = useState(0);
  const ws = useWorkspace();
  const profile = ws.selectedProfile;
  const permissions = useAuth(auth => auth.permissions);
  const creator = access === "creator";
  const session = useWorkspaceSession();
  const tree = useModuleTree(profile);
  const documentsEnabled = !!tree && enabledModulesInTree(tree, profile).includes("documents");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [tableRevision, setTableRevision] = useState(0);
  const [invoiceLoadError, setInvoiceLoadError] = useState("");
  const [libraryTables, setLibraryTables] = useState<TextSourceTable[]>([]);
  const [profileTables, setProfileTables] = useState<TextSourceTable[]>([]);
  const linkedTables = creator ? profileTables : libraryTables;
  const [templateCatalogue, setTemplateCatalogue] = useState<InvoiceTemplateSummary[]>([]);
  const [templateCatalogueLoading, setTemplateCatalogueLoading] = useState(false);
  const [installed, setInstalled] = useState<InvoiceTemplateSummary[]>([]);
  const enabledTemplates = useMemo(() => templatesInScope(installed, creator), [installed, creator]);
  const [templateCatalogueError, setTemplateCatalogueError] = useState("");
  const page = useMemo(() => ({ active: true }), [session, profile, documentsEnabled]);
  useEffect(() => {
    page.active = true;
    return () => { page.active = false; };
  }, [page]);
  const activationBusy = busy || templateCatalogueLoading || !catalogueReady || !tablesReady;
  const deleteBusy = busy || templateCatalogueLoading || !catalogueReady || !session || !documentsEnabled;
  const guard = useGuardedAction(session, profile, access, ws.schemaRevision, text, documentsEnabled, templateCatalogue, installed, templateCatalogueLoading);

  function leaveDraft(leave: () => void) {
    if (text) return textLeave.current?.(leave);
    if (!busy) leave();
  }
  useImperativeHandle(beforeLeave, () => leaveDraft);

  function backToLibrary() {
    setText(undefined); setError(""); setOk("");
  }

  function openTemplate(template: InvoiceTemplateSummary, action: "edit" | "copy", recordId?: string) {
    const local = !!template.profileLocal;
    const own = templateAccess(access, local);
    if (own && action === "edit" && !profileTemplateActions(own, template).canEdit) return;
    setError(""); setOk("");
    const enabled = templatesInScope(installed, local);
    const active = namedTemplate(enabled, template.templateName);
    const conflict = namedTemplate(templatesInScope(installed, !local), template.templateName) ?? (active?.templateId !== template.templateId ? active : undefined);
    if (action !== "copy" && conflict) {
      setError(tr("text-template-name-used", { name: template.templateName, table: conflict.inputTableName }));
      return;
    }
    if (template.format === "text") {
      const draft = textDraft(DEFAULT_TEXT_PDF_LAYOUT, template, templateHeads(template.templateName, local ? [] : templateCatalogue, enabled, template.format));
      setText({ draft: action === "copy" ? copyTextDraft(draft, [...templateCatalogue, ...installed], template.existingTables) : draft, recordId });
    } else onForm(template);
  }

  useEffect(() => {
    if (handoffUsed.current || !handoff?.has("editTemplate") || !tablesReady || !catalogueReady || !session?.isCurrent()) return;
    handoffUsed.current = true;
    const target = templateHandoff(handoff, profile, enabledTemplates, linkedTables);
    if (target) openTemplate(target.template, "edit", normalizeRecordId(target.invoice) ?? undefined);
    else setError(tr("template-workspace-handoff-error"));
  }, [handoff, tablesReady, catalogueReady, session, profile, enabledTemplates, linkedTables]);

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

  /** One click, when the names in the template say which tables it reads. Otherwise the form shows what is missing. */
  async function enableTemplate(template: InvoiceTemplateSummary, isCurrent: () => boolean) {
    const current = () => isCurrent() && !!session?.isCurrent() && useWorkspace.getState().selectedProfile === profile;
    if (deleteBusy || !session || !current()) return;
    setBusy(true); setError(""); setOk("");
    try {
      const result = await saveTemplate({
        format: template.format, source: template.sourceCode, profile, name: template.templateName, local: false, choices: {}, template,
      }, { session, permissions, isCurrent: current });
      if (result === "stopped" || !current()) return;
      if (result === "connect") return onForm(template);
      useWorkspace.getState().bumpSchemaRevision();
      await published(template.templateName);
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { if (page.active) setBusy(false); }
  }

  async function published(name: string, local = false) {
    backToLibrary();
    setOk(tr(local ? "profile-templates-saved" : "template-workspace-published", { name, profile }));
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
    void guard(null, async isCurrent => {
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
        + (template.issueClosure ? " " + tr("text-template-detach-closing") : "");
    if (!await requestConfirm({ title, description, confirmLabel: title, cancelLabel: local ? tr("template-workspace-keep") : undefined })
      || !isCurrent() || !session?.isCurrent() || isSwitching() || useWorkspace.getState().selectedProfile !== profile) return;
    setBusy(true); setError(""); setOk("");
    try {
      const result = await documentsApi.applyInvoiceTemplateTable(profile, template.templateName, template.templateVersionId, { detach: true });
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
      if (page.active) setOk(tr("text-template-detached", { name: template.templateName }));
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
    void Promise.all([session.profileDetails(profile).fetch({ force: tableRevision > 0 }),
      session.tableCatalog(profile).fetch(), invoices]).then(([details, catalog, issued]) => {
      if (!isCurrent()) return;
      const tables = templateSourceTables(details, profile, issued);
      // Templates of the profile start only from its own tables, never from a shared invoice.
      setProfileTables(profileTemplateSources(profile, permissions, tables.map(table => ({ ...table, issued: undefined })), catalog));
      if (creator) {
        setTablesReady(true);
        return;
      }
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

  if (text && session) return <TextTemplateWorkspace initial={text.draft} initialRecordId={text.recordId} beforeLeave={textLeave} access={access}
    session={session} profile={profile} libraryTables={libraryTables} profileTables={profileTables} library={templateCatalogue} installed={installed}
    canPublish={!!documentsEnabled && !activationBusy} onClose={backToLibrary} onPublished={published} />;

  return (
    <div className="space-y-4">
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
      {tree && !documentsEnabled && <FeedbackAlert tone="warning">{tr("invoice-document-module-required")}</FeedbackAlert>}
      {!tablesReady && !busy && retryTables}
      <TemplateLibrary profile={profile} catalogue={templateCatalogue} installed={installed} access={access}
        drafts={session && documentsEnabled ? templateDrafts(session, profile, access).list() : []}
        busy={activationBusy || !session || !documentsEnabled} loading={templateCatalogueLoading || !tree}
        canRefresh={!busy && !!session && !!documentsEnabled} onRefresh={loadInvoiceCatalogue} onOpen={openTemplate}
        onDelete={deleteTemplate} deleteBusy={deleteBusy}
        onEnable={template => void guard(null, current => enableTemplate(template, current))} onSettings={onForm}
        onDetach={template => void guard(null, current => detachTemplate(template, current))}
        onNew={() => setText({ draft: textDraft(DEFAULT_TEXT_PDF_LAYOUT) })}
        onAdd={() => onForm()}
        onResume={draft => setText({ draft })}
        onDiscard={draft => void guard(null, async current => {
          if (!await requestConfirm({ title: tr("template-workspace-discard"), description: draft.name || tr("nav-new-document-template"),
            confirmLabel: tr("common-discard"), destructive: true }) || !current() || !session?.isCurrent()) return;
          templateDrafts(session, profile, access).discard(draft.id);
          refreshDrafts(value => value + 1);
        })} />
    </div>
  );
}
