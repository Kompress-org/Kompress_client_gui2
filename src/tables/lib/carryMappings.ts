import { translate as uiMessage } from "../../i18n";
import { incrementTrailingNumber, midnightDateTime, todayDateString, todayForField } from "../../records/lib/behaviour.ts";
import { diagnosticsFor, semanticKindFor } from "../../records/lib/semantics.ts";
import type { FieldDefinition, FormStateShape } from "../../records/lib/state.ts";

export type CarryDestination =
  | { kind: "this" }
  | { kind: "child"; table: string; link_column: string }
  | { kind: "parent"; link_column: string };

export type CarryRule =
  | { rule: "copy"; source: string }
  | { rule: "increment"; source: string }
  | { rule: "sticky" }
  | { rule: "today" }
  | { rule: "clear" };

export type CarryRuleKind = CarryRule["rule"];
export type CarryFields = Record<string, CarryRule>;
export type CarryTransfer = { destination: CarryDestination; fields: CarryFields };
export type CarryRules = {
  defaults: CarryTransfer[];
  mine: { transfers: CarryTransfer[]; seen_defaults: CarryTransfer[] } | null;
};
export type CarryScope = "everyone" | "me";
export type EffectiveCarryRules = { effective: CarryTransfer[]; defaults_changed: boolean };
export type CarryDefaultChange = { destination: CarryDestination; field: string } & (
  | { kind: "added"; rule: CarryRule }
  | { kind: "removed"; rule: CarryRule }
  | { kind: "changed"; from: CarryRule; to: CarryRule }
);

export function carryDestinationKey(destination: CarryDestination): string {
  switch (destination.kind) {
    case "this": return JSON.stringify(["this"]);
    case "child": return JSON.stringify(["child", destination.table, destination.link_column]);
    case "parent": return JSON.stringify(["parent", destination.link_column]);
  }
}

export function carryFieldsFor(transfers: CarryTransfer[] | undefined, destination: CarryDestination): CarryFields {
  const key = carryDestinationKey(destination);
  return transfers?.find((transfer) => carryDestinationKey(transfer.destination) === key)?.fields ?? {};
}

type CarryDestinationOption = { key: string; destination: CarryDestination; table: string };

export function carryDestinations(source: FormStateShape): CarryDestinationOption[] {
  const destinations: CarryDestinationOption[] = [];
  const add = (destination: CarryDestination, table: string) => {
    destinations.push({ key: carryDestinationKey(destination), destination, table });
  };
  add({ kind: "this" }, source.tableName);
  for (const field of source.fields) {
    if (field.childReference) {
      const { table, column } = field.childReference;
      if (column) add({ kind: "child", table, link_column: column }, table);
    } else if (field.linkTargetTable) {
      add({ kind: "parent", link_column: field.dataKey }, field.linkTargetTable);
    }
  }
  return destinations;
}

export function carrySourceFields(source: FormStateShape): FieldDefinition[] {
  return source.fields.filter((field, index) => !field.childReference && !field.linkedValue
    && !source.childReferenceFields.has(index) && !source.referenceDisplayFields.has(index));
}

export function carrySourceValues(source: FormStateShape, mappings: CarryFields): Record<string, string> {
  const allowed = new Set(carrySourceFields(source).map((field) => field.dataKey));
  const values = new Map<string, string>();
  for (const mapping of Object.values(mappings)) {
    if (mapping.rule !== "copy" && mapping.rule !== "increment") continue;
    if (!mapping.source || !allowed.has(mapping.source)) throw new Error(uiMessage("ui-final-1df05fe25e4b"));
    const index = source.fields.findIndex((field) => field.dataKey === mapping.source);
    const value = source.values[index] ?? "";
    const error = diagnosticsFor(semanticKindFor(source.fields[index].dataType), value).find((item) => item.level === "error");
    if (error) throw new Error(`${mapping.source}: ${error.message}`);
    values.set(mapping.source, value);
  }
  return Object.fromEntries(values);
}

export function carryMappingValue(mapping: CarryRule, field: FieldDefinition, sources: Record<string, string>, sticky: Record<string, string>, timezone?: string): string | undefined {
  switch (mapping.rule) {
    case "copy": return Object.hasOwn(sources, mapping.source) ? sources[mapping.source] : undefined;
    case "increment": {
      const value = Object.hasOwn(sources, mapping.source) ? sources[mapping.source] : undefined;
      return value === undefined ? undefined : incrementTrailingNumber(value) ?? undefined;
    }
    case "sticky": return Object.hasOwn(sticky, field.dataKey) ? sticky[field.dataKey] : undefined;
    case "today": {
      const today = todayDateString(timezone);
      return todayForField({ fieldType: field.dataType, todayDate: today, todayDateTime: midnightDateTime(today) });
    }
    case "clear": return "";
  }
}

/** Every field whose rule differs between what is saved and what was edited, in the order of the saved ones. */
export function carryRuleDifferences(saved: CarryTransfer[], edited: CarryTransfer[]) {
  const destinations = new Map([...saved, ...edited].map(({ destination }) => [carryDestinationKey(destination), destination]));
  const same = (left?: CarryRule, right?: CarryRule) => left?.rule === right?.rule && ruleSource(left) === ruleSource(right);
  return [...destinations.values()].flatMap((destination) => {
    const [before, after] = [carryFieldsFor(saved, destination), carryFieldsFor(edited, destination)];
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((field) => !same(before[field], after[field]))
      .map((field) => ({ destination, field, saved: before[field] as CarryRule | undefined, edited: after[field] as CarryRule | undefined }));
  });
}

function ruleSource(rule?: CarryRule) {
  return rule && "source" in rule ? rule.source : null;
}

export function carryRulesFingerprint(transfers: CarryTransfer[]): string {
  const destinations = transfers.map(({ destination, fields }) => [
    carryDestinationKey(destination),
    Object.keys(fields).sort().map((field) => {
      const mapping = fields[field];
      return [field, mapping.rule, "source" in mapping ? mapping.source : null];
    }),
  ] as const);
  return JSON.stringify(destinations.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0));
}
