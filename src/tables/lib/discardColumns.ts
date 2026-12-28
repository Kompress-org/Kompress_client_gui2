import { translate as tr } from "@/i18n";

export function discardColumns(columns: string[]) {
  return {
    title: tr("design-remove-columns-button"),
    description: tr("design-discard-columns", { columns: columns.join(", "), count: columns.length }),
    confirmLabel: tr("common-remove"),
    destructive: true,
  };
}
