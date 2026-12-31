import { canManage, STRUCT_TABLE, type Permission } from "@/auth/authz";
import { DEFAULT_TEXT_PDF_LAYOUT, documentsApi, type InvoiceTemplateFormat, type IssueClosure, type TextPdfLayout } from "@/documents/api";
import { hasInvoiceRenderFunction, startTable } from "@/documents/lib/invoiceHydration";
import { closingPostings, invoiceTemplatesFromResponse, namedTemplate, profileTemplateSources, type InvoiceTemplateSummary, type PostingChoice } from "@/documents/lib/invoiceTemplates";
import { planProblem } from "@/documents/lib/tableProblem";
import { translate as tr, translateError } from "@/i18n";
import { invoiceTables } from "@/modules/einvoicing/printed/tables";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { WorkspaceSession } from "@/workspace/workspaceCache";
import { templatePlan } from "./plan";
import { templateSourceTables } from "./sourceTables";

export type TemplateForm = {
  format: InvoiceTemplateFormat;
  source: string;
  profile: string;
  name: string;
  /** Saved only in the profile, not in the shared library. */
  local: boolean;
  /** The connections picked by hand. */
  choices: Record<string, string>;
  /** Null leaves the record open, nothing keeps the rule of the profile. */
  closure?: IssueClosure | null;
  layout?: TextPdfLayout;
  /** Saves a new version of this template instead of a new one. */
  template?: InvoiceTemplateSummary;
};

/** The versions the person saw when the form opened. */
export type SeenVersions = { active?: string; published?: string };
/** `connect` asks for a look at the connections first. */
export type SaveResult = "saved" | "stopped" | "connect";
type Session = Pick<WorkspaceSession, "profileDetails" | "tableCatalog" | "profileTree" | "invalidateAll" | "invalidateCounts">;

export async function readContract(format: InvoiceTemplateFormat, source: string) {
  let contract: { fields: string[]; collections: string[] };
  if (format === "typst") {
    if (!hasInvoiceRenderFunction(source)) throw new Error(tr("invoice-template-render-function-required"));
    contract = { fields: await documentsApi.parseInvoiceTemplateContract(source, format), collections: [] };
  } else {
    const outline = await documentsApi.textTemplateOutline(source, []);
    if (outline.problem) throw new Error(outline.problem.message);
    contract = { fields: outline.fields, collections: outline.tags.filter(tag => tag.kind === "open").map(tag => tag.path) };
  }
  if (!contract.fields.length) throw new Error(tr("template-add-no-fields"));
  return contract;
}

export async function readProfile({ format, profile, local }: Pick<TemplateForm, "format" | "profile" | "local">,
  session: Session, permissions: Permission[], force = false) {
  const [details, catalog, tree, inProfile, inLibrary] = await Promise.all([
    session.profileDetails(profile).fetch({ force }), session.tableCatalog(profile).fetch(), session.profileTree.fetch(),
    documentsApi.listEnabledDocumentTemplates(profile), local ? undefined : documentsApi.listDocumentTemplates(format),
  ]);
  // Templates on other tables can be saved even when the invoice tables can not be read.
  let unreadable: unknown;
  const issued = local ? undefined : await invoiceTables(tree).catch(cause => { unreadable = cause; return undefined; });
  const available = templateSourceTables(details, profile, issued);
  return {
    // Without the right to manage tables a template can only be new and stay in the profile.
    creator: !canManage(permissions, STRUCT_TABLE),
    tables: local ? profileTemplateSources(profile, permissions, available, catalog) : available,
    postings: (details.tables ?? []).map((table: any) => ({ ...table, columns: table.columns ?? [] })) as Parameters<typeof closingPostings>[0],
    enabled: invoiceTemplatesFromResponse(inProfile), library: invoiceTemplatesFromResponse(inLibrary), unreadable,
  };
}

const closes = (rule: IssueClosure, choice: PostingChoice) => (["state_column", "posting_table", "posting_column", "link_column"] as const)
  .every(key => rule[key] === choice[key]) && choice.states.includes(rule.when_state) && choice.finals.includes(rule.final_state);

/** Where the form leads with what is known now. Saving works it out once more from fresh data. */
export function templateState({ source, profile, name, format, local, choices, closure }: TemplateForm,
  contract: Awaited<ReturnType<typeof readContract>>, { creator, tables, postings, enabled, library, unreadable }: Awaited<ReturnType<typeof readProfile>>) {
  const active = namedTemplate(enabled, name);
  const published = namedTemplate(library, name, format);
  const taken = active && (creator || active.format !== format || !!active.profileLocal !== local) ? active : undefined;
  const plan = templatePlan({
    ...contract, profile, tables, local, active: taken ? undefined : active, root: (active ?? published)?.inputTableName,
    unchanged: active?.sourceCode === source, choices,
  });
  // The page eFaktúra closes a shared invoice by itself.
  const root = startTable(tables, plan.root, profile);
  const closing = !local && root && !root.issued ? closingPostings(postings, root.name) : undefined;
  const problem = taken ? tr("text-template-name-used", { name, table: taken.inputTableName })
    : !plan.problem ? "" : unreadable && plan.problem.kind === "names" && plan.problem.match.kind === "shared" ? translateError(unreadable)
    : planProblem(plan.problem, active);
  const ready = !taken && !!plan.step && (!closure || !!closing?.some(choice => closes(closure, choice)));
  return { active, published, plan, closing, problem, ready, open: !!taken || plan.open };
}

const sameLayout = (left: TextPdfLayout, right: TextPdfLayout) => (Object.keys(DEFAULT_TEXT_PDF_LAYOUT) as (keyof TextPdfLayout)[])
  .every(key => left[key] === right[key]);

/** Saves the template and turns it on in the profile. Nothing is written before it fits the tables.
 * Without `looked` only a template whose names lead to every column is saved. */
export async function saveTemplate(form: TemplateForm, { session, permissions, isCurrent, seen, looked = false }: {
  session: Session; permissions: Permission[]; isCurrent: () => boolean; seen?: SeenVersions; looked?: boolean;
}): Promise<SaveResult> {
  const { format, source, profile, name, local, closure, template } = form;
  const [contract, known] = await Promise.all([readContract(format, source), readProfile(form, session, permissions, true)]);
  const { active, published, plan, problem, ready } = templateState(form, contract, known);
  if (!looked && plan.open) return "connect";
  if (!ready) throw new Error(problem || tr("documents-close-needs-posting", { table: plan.root }));

  const layout = form.layout ?? template?.pdfLayout ?? (active ?? published)?.pdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT;
  // The same file again is the same version, so nothing new is registered for it.
  const kept = [active, published].find(version => version?.sourceCode === source
    && (format !== "text" || sameLayout(version.pdfLayout ?? DEFAULT_TEXT_PDF_LAYOUT, layout)));
  let rendererVersion = "";
  if (format === "typst" && !kept) {
    const renderer = await documentsApi.getTypstStatus();
    if (!renderer.available) throw new Error(tr("invoice-typst-unavailable", { error: renderer.error }));
    rendererVersion = renderer.version;
  }
  const changed = !!seen && (seen.active !== active?.templateVersionId || seen.published !== published?.templateVersionId);
  const earlier = published ?? active;
  if ((changed || (seen && !template && earlier && earlier.sourceCode !== source)) && !await requestConfirm({
    title: tr(changed ? "template-add-changed" : "template-add-exists", { name }), description: tr("template-add-exists-help"), confirmLabel: tr("template-add-new-version"),
  })) return "stopped";
  if (!isCurrent()) return "stopped";

  if (local) {
    if (kept && plan.step === "keep") return "saved";
    await documentsApi.saveProfileDocumentTemplate({
      profileName: profile, templateName: name, templateSource: source, existingTables: plan.reads!.existingTables,
      expectedTemplateVersionId: active?.templateVersionId,
      ...(format === "text" ? { format, pdfLayout: layout } : { format, rendererVersion: rendererVersion || kept!.compilerVersion }),
    });
    session.invalidateCounts();
    return "saved";
  }
  const register = async () => {
    const registered = await documentsApi.registerInvoiceTemplate(name, plan.root, source, rendererVersion, format, format === "text" ? layout : undefined);
    return String((registered.template_version ?? registered.templateVersion)?.id);
  };
  const id = kept?.templateVersionId ?? await register();
  const apply = async (version: string, options: Parameters<typeof documentsApi.applyInvoiceTemplateTable>[5]) => {
    const applied = await documentsApi.applyInvoiceTemplateTable(profile, name, version, [], plan.step === "keep" || options?.detach ? [] : plan.reads!.fieldBindings, options);
    if (!applied.success) throw new Error(tr("msg-the-template-was-refused"));
  };
  if (plan.step === "keep") {
    await apply(id, {});
    if (closure !== undefined) await apply(id, { issueClosure: closure });
  } else if (plan.step === "attach") {
    await apply(id, { existingTables: plan.reads!.existingTables, issueClosure: closure });
  } else {
    await apply(active!.templateVersionId, { detach: true });
    // Detaching removes the rule too, so it goes along with the new connections.
    const rule = closure === undefined && plan.root === active!.inputTableName ? active!.issueClosure : closure;
    await apply(id, { existingTables: plan.reads!.existingTables, issueClosure: rule }).catch(cause => {
      session.invalidateAll();
      throw new Error(tr("template-connect-off", { name, error: translateError(cause) }));
    });
  }
  session.invalidateAll();
  return "saved";
}
