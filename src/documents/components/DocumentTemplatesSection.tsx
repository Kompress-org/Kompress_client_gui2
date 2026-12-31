import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import { useAuth } from "@/auth/store";
import type { ProfileTemplateAccess } from "@/auth/authz";
import { documentsApi } from "@/documents/api";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, translateRefusal } from "@/i18n";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { useModuleTree, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { invoiceTemplatesFromResponse, profileTemplateActions, templateAccess, templateHandoff, templatesInScope, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { isSwitching } from "@/connection_management/context";
import { saveTemplate } from "../add_template/saveTemplate";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { TemplateLibrary, versionLabel } from "./TemplateLibrary";
import { deleteAfterReview, profileOutside, templateDeletionReview } from "../lib/templateDeletion";
import { TemplateDeletionDetails } from "./TemplateDeletionReview";
import { TextTemplateWorkspace } from "./TextTemplateWorkspace";
import { requestConfirm, requestInteractionDialog } from "@/shared/utils/confirmService";

export type TemplateLeaveRef = RefObject<((leave: () => void) => void) | null>;

export function DocumentTemplatesSection({ beforeLeave, handoff, access, onForm }: {
  beforeLeave: TemplateLeaveRef;
  handoff?: URLSearchParams;
  access: ProfileTemplateAccess;
  /** Opens the form, with a template for its settings. */
  onForm: (template?: InvoiceTemplateSummary) => void;
}) {
  const [text, setText] = useState<{ template?: InvoiceTemplateSummary; handoff?: URLSearchParams }>();
  const textLeave = useRef<TemplateLeaveRef["current"]>(null);
  const handoffUsed = useRef(false);
  const [catalogueReady, setCatalogueReady] = useState(false);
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
  const blocked = busy || templateCatalogueLoading || !catalogueReady || !session || !documentsEnabled;
  const guard = useGuardedAction(session, profile, access, ws.schemaRevision, text, documentsEnabled, templateCatalogue, installed, templateCatalogueLoading);

  function leaveDraft(leave: () => void) {
    if (text) return textLeave.current?.(leave);
    if (!busy) leave();
  }
  useImperativeHandle(beforeLeave, () => leaveDraft);

  function backToLibrary() {
    setText(undefined); setError(""); setOk("");
  }

  function openText(template?: InvoiceTemplateSummary, handoff?: URLSearchParams) {
    setError(""); setOk(""); setText({ template, handoff });
  }

  useEffect(() => {
    if (handoffUsed.current || !handoff?.has("editTemplate") || !catalogueReady || !session?.isCurrent()) return;
    handoffUsed.current = true;
    const template = templateHandoff(handoff, profile, enabledTemplates);
    if (template?.format === "text") openText(template, handoff);
    else if (template) onForm(template);
    else setError(tr("template-workspace-handoff-error"));
  }, [handoff, catalogueReady, session, profile, enabledTemplates]);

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
    if (blocked || !session || !current()) return;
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

  async function published(name: string) {
    backToLibrary();
    setOk(tr("template-workspace-published", { name, profile }));
    await loadInvoiceCatalogue();
  }

  function deleteTemplate(template: InvoiceTemplateSummary) {
    if (blocked || !session) return;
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
    if (own && (blocked || !installed.includes(template) || !profileTemplateActions(own, template).canDetach)) return;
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
      setInstalled(items => items.filter(item => item !== template));
      await loadInvoiceCatalogue();
      if (page.active) setOk(tr("text-template-detached", { name: template.templateName }));
    } catch (cause) {
      if (session.isCurrent() && isCurrent()) setError(translateRefusal(cause));
    } finally { if (page.active) setBusy(false); }
  }

  useEffect(() => {
    void loadInvoiceCatalogue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, documentsEnabled, session, page]);

  if (text && session) return <TextTemplateWorkspace template={text.template} handoff={text.handoff} profile={profile} session={session}
    beforeLeave={textLeave} onClose={backToLibrary} onSaved={published} />;

  return (
    <div className="space-y-4">
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}
      {ok && (
        <FeedbackAlert tone="success" descriptionClassName="whitespace-pre-wrap">{ok}</FeedbackAlert>
      )}
      {templateCatalogueError && <ErrorAlert>{templateCatalogueError}</ErrorAlert>}
      {tree && !documentsEnabled && <FeedbackAlert tone="warning">{tr("invoice-document-module-required")}</FeedbackAlert>}
      <TemplateLibrary profile={profile} catalogue={templateCatalogue} installed={installed} access={access}
        busy={blocked} loading={templateCatalogueLoading || !tree}
        canRefresh={!busy && !!session && documentsEnabled} onRefresh={loadInvoiceCatalogue} onEdit={openText}
        onDelete={deleteTemplate}
        onEnable={template => void guard(null, current => enableTemplate(template, current))} onSettings={onForm}
        onDetach={template => void guard(null, current => detachTemplate(template, current))}
        onNew={() => openText()}
        onAdd={() => onForm()} />
    </div>
  );
}
