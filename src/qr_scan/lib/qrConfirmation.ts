import { translate as tr } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";
import { saveQrMapping, type QrColumnMapping, type qrSubmissionIssues } from "./qrTableMapping";

export function qrConfirmation(table: string, issues: ReturnType<typeof qrSubmissionIssues>,
  fieldLabel: (key: string) => string, confirmLabel: string): ConfirmRequest | null {
  const { missing, ignored, overwritten } = issues;
  if (!missing.length && !ignored.length && !overwritten.length) return null;
  return {
    title: tr("qr-confirm-title", { table }),
    description: [
      missing.length && tr("qr-confirm-missing", { columns: missing.join(", ") }),
      ignored.length && tr("qr-confirm-ignored", { columns: ignored.map(fieldLabel).join(", ") }),
      overwritten.length && tr("qr-confirm-overwrite", { columns: overwritten.join(", ") }),
    ].filter(Boolean).join(" "),
    confirmLabel, tone: "warning",
  };
}

export function discardQrEdits(table: string, dirty: boolean): ConfirmRequest | null {
  return dirty ? {
    title: tr("qr-discard-edits", { table }),
    description: tr("qr-discard-warning"),
    confirmLabel: tr("common-discard"), destructive: true,
  } : null;
}

export function changeQrMapping(profile: string, table: string, mapping: QrColumnMapping, field: string, column: string,
  label: (key: string) => string, setMapping: (next: QrColumnMapping) => void) {
  const replaced = column && Object.keys(mapping).find(key => key !== field && mapping[key] === column);
  const next = { ...mapping, [field]: column };
  if (replaced) delete next[replaced];
  const warning: ConfirmRequest | null = replaced ? {
    title: tr("qr-move-column", { table, column }),
    description: tr("qr-move-warning", { field: label(replaced), next: label(field) }),
    confirmLabel: tr("qr-move-mapping"), destructive: true,
  } : null;
  return { warning, apply: () => { saveQrMapping(profile, table, next); setMapping(next); } };
}
