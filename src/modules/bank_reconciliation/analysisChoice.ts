import { translate as tr } from "@/i18n";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import { confirmUnsavedChanges } from "@/shared/utils/unsaved";
import type { BankBinding, BankPreview, BankWorkspace } from "./bankReconciliation";

export async function workspaceForPreview(
  workspace: BankWorkspace | null, bindingId: string, reload: () => Promise<BankWorkspace>,
) {
  if (workspace?.bindings.some(binding => binding.id === bindingId)) return workspace;
  const latest = await reload();
  if (!latest.bindings.some(binding => binding.id === bindingId)) throw new Error(tr("bank-binding-changed"));
  return latest;
}

export async function chooseAnalysisMode(
  binding: BankBinding, importing: BankPreview | null, canConfirm: boolean, dirty: boolean,
): Promise<1 | 2 | null> {
  const warning = dirty ? tr("bank-review-discard") : "";
  if (!canConfirm) return await confirmUnsavedChanges(dirty, warning) ? 1 : null;

  const choice = await requestInteractionDialog({
    title: tr(importing ? "bank-import-analyse" : "bank-analyse-again"),
    tone: "warning",
    body: [
      [binding.name, binding.iban, binding.currency].filter(Boolean).join(" · "),
      importing && tr("bank-import-scope", { count: importing.statements.length }),
      tr("bank-analysis-scope"),
      warning,
    ].filter(Boolean).join("\n\n"),
    buttons: [
      { id: "cancel", label: tr("common-cancel"), variant: "outline" },
      { id: "analyse", label: tr(importing ? "bank-import-only" : "bank-analyse-only"), variant: "secondary" },
      { id: "automatic", label: tr(importing ? "bank-import-automatic" : "bank-analyse-automatic") },
    ],
  });
  return choice === "automatic" ? 2 : choice === "analyse" ? 1 : null;
}
