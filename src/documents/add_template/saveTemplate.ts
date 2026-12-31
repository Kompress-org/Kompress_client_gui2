import { canManage, STRUCT_TABLE, type Permission } from "@/auth/authz";
import { DEFAULT_TEXT_PDF_LAYOUT, documentsApi, type InvoiceTemplateFormat } from "@/documents/api";
import { hasInvoiceRenderFunction, type ExistingTextTables } from "@/documents/lib/invoiceHydration";
import { invoiceTemplatesFromResponse, namedTemplate, profileTemplateSources, type InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { tableProblem, templateConflict } from "@/documents/lib/tableProblem";
import { importedText } from "@/documents/lib/templateDraft";
import { translate as tr } from "@/i18n";
import { invoiceTables } from "@/modules/einvoicing/printed/tables";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { WorkspaceSession } from "@/workspace/workspaceCache";
import { templatePlan } from "./plan";
import { templateSourceTables } from "./sourceTables";

export type TemplateForm = {
  format: InvoiceTemplateFormat;
  path: string;
  profile: string;
  name: string;
  /** The links picked where a list has more than one. */
  links: Record<string, string>;
  /** Saves a new version of this template instead of a new one. */
  template?: InvoiceTemplateSummary;
};

export type SaveResult = { kind: "saved" } | { kind: "stopped" } | { kind: "links"; root: string; lists: ExistingTextTables["lists"] };
type Session = Pick<WorkspaceSession, "profileDetails" | "tableCatalog" | "profileTree" | "invalidateAll" | "invalidateCounts">;

async function readFields(format: InvoiceTemplateFormat, source: string) {
  if (format === "typst") {
    if (!hasInvoiceRenderFunction(source)) throw new Error(tr("invoice-template-render-function-required"));
    return { fields: await documentsApi.parseInvoiceTemplateContract(source, format), collections: [] };
  }
  const outline = await documentsApi.textTemplateOutline(source, []);
  if (outline.problem) throw new Error(outline.problem.message);
  return { fields: outline.fields, collections: outline.tags.filter(tag => tag.kind === "open").map(tag => tag.path) };
}

/** Saves the file and turns the template on in the profile. Nothing is written before the file fits the tables. */
export async function saveTemplate({ format, path, profile, name, links, template }: TemplateForm,
  { session, permissions, isCurrent }: { session: Session; permissions: Permission[]; isCurrent: () => boolean }): Promise<SaveResult> {
  // Without the right to manage tables a template can only stay in the profile.
  const creator = !canManage(permissions, STRUCT_TABLE);
  const local = creator || !!template?.profileLocal;
  const file = await documentsApi.renderTemplate(path);
  const source = format === "text" ? importedText(file) : file;
  const { fields, collections } = await readFields(format, source);
  if (!fields.length) throw new Error(tr("template-add-no-fields"));
  const [details, catalog, tree, inProfile, inLibrary] = await Promise.all([
    session.profileDetails(profile).fetch({ force: true }), session.tableCatalog(profile).fetch(), session.profileTree.fetch(),
    documentsApi.listEnabledDocumentTemplates(profile), local ? undefined : documentsApi.listDocumentTemplates(format, name),
  ]);
  const active = namedTemplate(invoiceTemplatesFromResponse(inProfile), name);
  const published = namedTemplate(invoiceTemplatesFromResponse(inLibrary), name, format);
  if (active && (creator || active.format !== format || !!active.profileLocal !== local)) {
    throw new Error(tr("text-template-name-used", { name, table: active.inputTableName }));
  }

  // Templates on other tables can be saved even when the invoice tables can not be read.
  let unreadable: unknown;
  const issued = local ? undefined : await invoiceTables(tree).catch(cause => { unreadable = cause; return undefined; });
  const available = templateSourceTables(details, profile, issued);
  const tables = local ? profileTemplateSources(profile, permissions, available, catalog) : available;
  const plan = templatePlan({ fields, collections, profile, tables, active, links });
  if (plan.kind === "links") return plan;
  if (plan.kind === "problem") throw plan.match.kind === "shared" && unreadable ? unreadable : new Error(tableProblem(plan.match));
  if (plan.kind === "changed") throw new Error(local ? tr("profile-templates-keep-links") : templateConflict(active!, plan.match));

  let rendererVersion = "";
  if (format === "typst") {
    const renderer = await documentsApi.getTypstStatus();
    if (!renderer.available) throw new Error(tr("invoice-typst-unavailable", { error: renderer.error }));
    rendererVersion = renderer.version;
  }
  const earlier = published ?? active;
  if (!template && earlier && earlier.sourceCode !== source && !await requestConfirm({
    title: tr("template-add-exists", { name }), description: tr("template-add-exists-help"), confirmLabel: tr("template-add-new-version"),
  })) return { kind: "stopped" };
  if (!isCurrent()) return { kind: "stopped" };

  const pdfLayout = (active ?? published)?.pdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT;
  if (local) {
    await documentsApi.saveProfileDocumentTemplate({
      profileName: profile, templateName: name, templateSource: source, existingTables: plan.tables!,
      expectedTemplateVersionId: active?.templateVersionId,
      ...(format === "text" ? { format, pdfLayout } : { format, rendererVersion }),
    });
    session.invalidateCounts();
    return { kind: "saved" };
  }
  // The server keeps one version of the same file, so saving again after a failure does not add another.
  const registered = await documentsApi.registerInvoiceTemplate(name, plan.root, source, rendererVersion, format, format === "text" ? pdfLayout : undefined);
  const version = registered.template_version ?? registered.templateVersion;
  const applied = await documentsApi.applyInvoiceTemplateTable(profile, name, String(version?.id), [], [], { existingTables: plan.tables });
  if (!applied.success) throw new Error(tr("msg-the-template-was-refused"));
  session.invalidateAll();
  return { kind: "saved" };
}
