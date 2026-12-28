import { translate as tr } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import type { BookEditor } from "./singleEntryDrafts";
import type { Period, PostingKind, Settings } from "./singleEntryAccounting";
import type { CarryLine } from "./carryForwardStreams";
import { periodLabel } from "./accountingWorkspace";
import { ReportBasis, type FinancialReportBundle } from "./financialReports";

export function ledgerAction(label: string, description: string, destructive = false): ConfirmRequest {
  return { title: label, confirmLabel: label, description, destructive, tone: destructive ? "danger" : "warning" };
}

export function removeLineReview(scope: string, line: CarryLine, label: string) {
  return ledgerAction(tr("impact-ledger-delete-line"), tr("impact-ledger-remove-line", {
    scope, id: line.row.id, label, count: line.conditions.length,
  }), true);
}

export function carryReview(scope: string, transfer?: { id: string; source: string }) {
  return transfer
    ? ledgerAction(tr("impact-ledger-carry-balances"), tr("impact-ledger-balance-sheet", { scope, ...transfer }))
    : ledgerAction(tr("accounting-carry-start"), tr("impact-ledger-start", { scope }));
}

export function snapshotReview(source: FinancialReportBundle["source"]) {
  const basis = tr(source.basis === ReportBasis.BeforeClosing ? "financial-before-closing" : "financial-posted-only");
  return ledgerAction(tr("financial-save"), `${periodLabel(source.period)} · ${source.currency} · ${basis}. ${tr("financial-save-help")}`);
}

/** Some standard sets also install the first transit line. Review the entire save before creating any rows. */
export function setupReview(label: string, change: string, dirty: boolean) {
  if (!change && !dirty) return null;
  return ledgerAction(label, [change, dirty && tr("impact-ledger-discard")].filter(Boolean).join(" "), dirty);
}

export function settingsImpact(profile: string, current: Settings, next: Settings, lineLabel: (id: string) => string) {
  if (current.allow_reopening !== next.allow_reopening) {
    return {
      label: tr(next.allow_reopening ? "single-entry-allow-reopening" : "impact-ledger-block-reopening"),
      change: tr(next.allow_reopening ? "impact-ledger-reopening" : "impact-ledger-reopening-off", { profile }),
    };
  }
  if (current.transit_line_id === next.transit_line_id) return null;
  const transitLabel = (id: string) => id ? lineLabel(id) : tr("single-entry-not-selected");
  return {
    label: tr("impact-ledger-change-transit"),
    change: tr("impact-ledger-transit", { profile, from: transitLabel(current.transit_line_id), to: transitLabel(next.transit_line_id) }),
  };
}

export function postingReview(editor: BookEditor, profile: string, period: Period | undefined, fields: Record<string, string>,
  lineCount: number, postingKind: PostingKind, automatic: boolean) {
  const document = fields.document_number;
  if (editor.kind === "revalue") {
    const rate = automatic ? tr("single-entry-revaluation-mode-2") : fields.exchange_rate;
    return ledgerAction(tr("single-entry-editor-revalue"), tr("impact-ledger-revalue", {
      profile, document, item: editor.label, date: formatTemporal(period?.ends_on ?? ""), rate,
    }));
  }
  const date = formatTemporal(fields.booked_on ?? "");
  if (editor.kind === "reverse") {
    return ledgerAction(tr("single-entry-editor-reverse"), tr("impact-ledger-reverse", {
      profile, document, date, original: editor.posting.document_number, id: editor.posting.id,
    }));
  }
  const obligation = editor.kind === "obligation" && !editor.obligation && lineCount > 0;
  if (editor.kind !== "posting" && !obligation) return null;
  const reference = obligation ? `${document} · ${fields.counterparty}` : document;
  return ledgerAction(tr(obligation ? "impact-ledger-save-post" : "posting-template-post"),
    tr("impact-ledger-post", { profile, document: reference, date, count: lineCount, kind: tr(`single-entry-posting-kind-${postingKind}`) }));
}
