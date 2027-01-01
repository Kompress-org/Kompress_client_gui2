import { translate as tr } from "@/i18n";
import type { Button, Column, Condition, Group, Match, Pair, Target, Value } from "../../api";
import { cellText } from "../../review/values";
import type { Setting } from "./differences";

export const rowName = (row: Target) => row.label || row.table.name || tr("connect-setup-new-row");
export const partName = (group: Group) =>
  group.label || rowName(group.targets.find(target => target.key === group.main) ?? group.targets[0]);

const columnText = (column: Column) => `${column.name || tr("connect-setup-column")} · ${column.table.name}`;
const either = (texts: string[]) => texts.join(` ${tr("connect-setup-or")} `);

function conditionText({ column, filled, values }: Condition) {
  return `${columnText(column)} ${filled ? tr("connect-setup-filled") : `${tr("connect-setup-is")} ${either(values)}`}`;
}

function onlyWhen(key: "connect-setup-only-when" | "connect-setup-value-only-when", conditions?: Condition[]) {
  return conditions?.length ? ` (${tr(key)} ${conditions.map(conditionText).join(" + ")})` : "";
}

export function pathText({ each, each_of, through = [] }: Pick<Group, "each" | "each_of" | "through">) {
  if (!each) return tr("connect-setup-once");
  const table = each.table.name;
  const text = each_of ? tr("connect-setup-each-linked", { table, link: each_of.name })
    : through.length ? tr("connect-setup-each-through", { table, parents: through.map(link => link.table.name).join(" → ") })
    : tr("connect-setup-each", { table });
  return `${text} (${[each, ...through].map(link => link.name).join(" → ")})`;
}

/** The texts of one side of a change. `rows` are the rows its values can link to. */
export function explain(setting: Setting, rows: Target[]): string {
  function rowText(key: string) {
    const row = rows.find(target => target.key === key);
    return row ? rowName(row) : tr("connect-setup-choose-row");
  }
  function pairText({ column, value }: Pair) {
    return `${column.name || tr("connect-setup-column")} = ${valueText(value)}`;
  }
  function matchesText(matches: Match[]) {
    return either(matches.map(match => match.pairs.map(pairText).join(" + ") + onlyWhen("connect-setup-only-when", match.only_when)));
  }
  function filtered(matches: Match[]) {
    return matches.length ? ` (${tr("connect-setup-child-filter")} ${matchesText(matches)})` : "";
  }
  function valueText(value: Value): string {
    return kindText(value.kind) + onlyWhen("connect-setup-value-only-when", value.only_when);
  }
  function kindText(kind: Value["kind"]): string {
    if (!kind) return tr("connect-setup-source-column");
    if ("Source" in kind) return columnText(kind.Source);
    if ("Child" in kind) return columnText(kind.Child.column) + filtered(kind.Child.find);
    if ("Fixed" in kind) {
      const cell = kind.Fixed.kind;
      return cell && "Link" in cell ? `${tr("connect-review-linked-record")} #${cell.Link.id}` : cellText(kind.Fixed) || tr("connect-setup-fixed");
    }
    if ("Today" in kind) return tr("connect-setup-today");
    if ("ThisRecord" in kind) return tr("connect-setup-this-record");
    if ("SourceRecord" in kind) return tr("connect-setup-source-record");
    if ("Row" in kind) return `${tr("connect-setup-row")}: ${rowText(kind.Row)}`;
    if ("Ask" in kind) {
      const { label, initial, suggest_next, suggest_from, suggest_column } = kind.Ask;
      return [`${tr("connect-setup-ask")}: ${label}`, suggest_next && tr("connect-setup-next"),
        suggest_from && rowText(suggest_from) + (suggest_column ? ` · ${suggest_column.name}` : ""),
        initial && `${tr("connect-setup-initial")}: ${valueText(initial)}`].filter(Boolean).join(", ");
    }
    if ("First" in kind) return either(kind.First.values.map(valueText));
    if ("Lookup" in kind) return `${tr("connect-setup-lookup")}: ${kind.Lookup.table.name}, ${matchesText(kind.Lookup.find)}`;
    if ("Share" in kind) return tr("connect-setup-share-description", { amount: kind.Share.amount.name, by: columnText(kind.Share.by) });
    if ("Reduced" in kind) {
      const { amount, column, find, label } = kind.Reduced;
      return `${columnText(amount)} − ${columnText(column)}${filtered(find)}${label && `, ${label}`}`;
    }
    if ("Remaining" in kind) {
      const { amount, owner, item, via, used_item, used_amount } = kind.Remaining;
      return `${tr("connect-setup-remaining-description", { amount: amount.name, used: used_amount.name, table: via.table.name })} (${
        owner.name} = ${via.name}, ${item.name} = ${used_item.name})`;
    }
    const { left, right } = "Multiply" in kind ? kind.Multiply : kind.Divide;
    return `(${valueText(left)} ${"Multiply" in kind ? "×" : "÷"} ${valueText(right)})`;
  }
  function buttonText({ label, done_label, stock, on_success }: Button) {
    return [label, done_label, pairText(on_success), stock && columnText(stock.quantity), stock && columnText(stock.owner)]
      .filter(Boolean).join(", ");
  }

  switch (setting.type) {
    case "name": case "part-name": case "row-name": return setting.text;
    case "source": case "table": return setting.table.name || tr("td-choose-table");
    case "condition": return conditionText(setting.condition);
    case "year-dates": return setting.columns.map(column => column.name).join(", ");
    case "button": return buttonText(setting.button);
    case "path": return pathText(setting.path);
    case "main": return rowText(setting.row);
    case "link-back": case "seal-date": return setting.column.name;
    case "reached-by": return columnText(setting.column);
    case "mapping": case "on-seal": case "on-issue": return valueText(setting.pair.value);
    case "find": return matchesText([setting.match]);
    case "remember": {
      const { table, keys, row, inputs } = setting.remember;
      return `${table.name}: ${[...keys.map(pairText), row.name, ...inputs.map(input => input.column.name)].join(", ")}`;
    }
    case "order": return setting.items.map(item => "targets" in item ? partName(item) : rowName(item)).join(" → ");
    default: return tr("common-yes");
  }
}

/** The name of a setting, the same as in the editor. */
export function settingName(setting: Setting): string {
  switch (setting.type) {
    case "name": return tr("connect-setup-name");
    case "source": return tr("connect-setup-source");
    case "condition": return tr("connect-setup-types");
    case "year-dates": return tr("connect-setup-year-dates");
    case "follow": return tr("connect-import-follow");
    case "seal-source": return tr("connect-setup-seal-source");
    case "button": return tr("connect-import-button");
    case "path": return tr("connect-import-path");
    case "part-name": return tr("connect-setup-part-name");
    case "main": return tr("connect-setup-main");
    case "link-back": return tr("connect-import-link-back");
    case "leave-out": return tr("connect-setup-leave-out");
    case "table": return tr("connect-import-table");
    case "row-name": return tr("connect-setup-row-name");
    case "mapping": return setting.pair.column.name || tr("connect-setup-column");
    case "on-seal": return `${tr("connect-setup-on-seal")} · ${setting.pair.column.name}`;
    case "on-issue": return `${tr("connect-import-on-issue")} · ${setting.pair.column.name}`;
    case "find": return tr("connect-setup-find");
    case "suggest-last": return tr("connect-setup-suggest-last");
    case "create": return tr("connect-setup-create");
    case "seal-date": return tr("connect-setup-seal-date");
    case "remember": return tr("connect-setup-remember");
    case "reached-by": return tr("connect-setup-reached");
    case "order": return tr("connect-import-order");
  }
}
