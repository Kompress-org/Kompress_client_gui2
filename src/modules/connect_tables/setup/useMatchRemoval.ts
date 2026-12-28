import { translate as tr } from "@/i18n";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import type { Match, Table } from "../api";
import { configuredMatch } from "./editing";

export function useMatchRemoval(table: Table, matches: Match[], onChange: (matches: Match[]) => void) {
  const review = useDraftAction([table, matches]);
  return (index: number) => {
    const match = matches[index];
    if (!match) return;
    void review(configuredMatch(match) ? {
      title: tr("connect-setup-remove-rule"),
      description: tr("connect-discard-match", { table: table.name, rule: index + 1, count: match.pairs.length }),
      confirmLabel: tr("connect-setup-remove-rule"), destructive: true,
    } : null, () => onChange(matches.filter((_, n) => n !== index)));
  };
}
