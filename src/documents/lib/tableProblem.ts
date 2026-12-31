import { translate as tr } from "@/i18n";
import { changedList, type ExistingTextTables, type TableMatch } from "./invoiceHydration";
import type { InvoiceTemplateSummary } from "./invoiceTemplates";
import type { PlanProblem } from "../add_template/plan";

export function tableProblem(match: Exclude<TableMatch, ExistingTextTables>) {
  return match.kind === "shared" ? tr("text-template-shared", { table: match.table, path: match.path })
    : match.kind === "unknown" ? tr("text-template-unknown", { path: match.path })
    : match.kind === "link" ? (match.use ? tr("text-template-link", { path: match.path, name: match.use }) : tr("text-template-link-unnamed", { path: match.path }))
    : match.kind === "mixed" ? tr("text-template-mixed", { path: match.path, table: match.table })
    : match.kind === "noParent" ? tr("text-template-no-parent", { list: match.scope.replaceAll("[]", "") })
    : tr("text-template-no-link", { list: match.scope.replaceAll("[]", ""), table: match.table, parent: match.parent });
}

export function templateConflict({ templateName: name, existingTables: saved }: InvoiceTemplateSummary, match: ExistingTextTables) {
  if (!saved) return tr("text-template-attach-again");
  if (match.root !== saved.root_table) return tr("text-template-root-changed", { name, saved: saved.root_table, table: match.root });
  const list = changedList(match, saved);
  return list ? tr("text-template-list-changed", { name, list: list.scope.replaceAll("[]", ""), saved: list.saved, table: list.table })
    : tr("text-template-attach-again");
}

/** Why a template can not be saved yet, for the person who has to choose. */
export function planProblem(problem: PlanProblem, active?: InvoiceTemplateSummary) {
  if (problem.kind === "names") return tableProblem(problem.match);
  if (problem.kind === "moved") return active && !active.profileLocal ? templateConflict(active, problem.match) : tr("profile-templates-keep-links");
  const fields = problem.fields.map(field => field || tr("blueprint-detail-source-table")).join(", ");
  return tr(problem.kind === "unsupported" ? "invoice-template-fields-unbound" : problem.kind === "far" ? "template-connect-far" : "template-connect-missing", { fields });
}
