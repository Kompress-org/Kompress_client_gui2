import type { RowRevision } from "@/records/lib/rowRevision";
import { translate as tr } from "@/i18n";
import type { FieldDefinition } from "./state.ts";

export type ConflictClassification =
  | "unchanged"
  | "server-only"
  | "mine-only"
  | "identical-concurrent"
  | "divergent"
  | "server-refreshed";

export type ConflictChoice = "mine" | "server";

export type ConflictValueSource = readonly string[] | Readonly<Record<string, string | null | undefined>>;

export type StaleSaveReviewInput = {
  fields: readonly FieldDefinition[];
  baselineValues: ConflictValueSource;
  mineValues: ConflictValueSource;
  serverValues: ConflictValueSource;
  latestServerRevision: RowRevision;
  quantityLedgerFields?: ReadonlySet<number>;
  serverOwnedFields?: ReadonlySet<number>;
  referenceDisplayFields?: ReadonlySet<number>;
  childReferenceFields?: ReadonlySet<number>;
};

export type StaleSaveReviewField = {
  index: number;
  dataKey: string;
  displayName: string;
  baseValue: string;
  mineValue: string;
  serverValue: string;
  classification: ConflictClassification;
  selectable: boolean;
};

export type StaleSaveReview = {
  fields: readonly StaleSaveReviewField[];
  divergentFields: readonly StaleSaveReviewField[];
  latestServerRevision: RowRevision;
};

export type AppliedStaleSaveReview = {
  ok: true;
  values: string[];
  baselineValues: string[];
  rowRevision: RowRevision;
  hasUnsavedChanges: boolean;
};

export type IncompleteStaleSaveReview = {
  ok: false;
  missingChoices: string[];
};

export type ApplyStaleSaveReviewResult = AppliedStaleSaveReview | IncompleteStaleSaveReview;

function valueAt(source: ConflictValueSource, index: number, dataKey: string): string {
  const value = Array.isArray(source)
    ? source[index]
    : (source as Readonly<Record<string, string | null | undefined>>)[dataKey];
  return value == null ? "" : String(value);
}

function isServerRefreshed(input: StaleSaveReviewInput, field: FieldDefinition, index: number): boolean {
  return (
    field.isComputed ||
    !!field.childReference ||
    input.quantityLedgerFields?.has(index) === true ||
    input.serverOwnedFields?.has(index) === true ||
    input.referenceDisplayFields?.has(index) === true ||
    input.childReferenceFields?.has(index) === true
  );
}

function classify(baseValue: string, mineValue: string, serverValue: string): Exclude<ConflictClassification, "server-refreshed"> {
  const mineChanged = mineValue !== baseValue;
  const serverChanged = serverValue !== baseValue;

  if (!mineChanged && !serverChanged) return "unchanged";
  if (!mineChanged) return "server-only";
  if (!serverChanged) return "mine-only";
  if (mineValue === serverValue) return "identical-concurrent";
  return "divergent";
}

export function reviewStaleSave(input: StaleSaveReviewInput): StaleSaveReview {
  const seenKeys = new Set<string>();
  const fields = input.fields.map((field, index): StaleSaveReviewField => {
    if (seenKeys.has(field.dataKey)) throw new Error(tr("dynamic-duplicate-conflict-review-datakey-datakey", { dataKey: field.dataKey }));
    seenKeys.add(field.dataKey);

    const baseValue = valueAt(input.baselineValues, index, field.dataKey);
    const mineValue = valueAt(input.mineValues, index, field.dataKey);
    const serverValue = valueAt(input.serverValues, index, field.dataKey);
    const serverRefreshed = isServerRefreshed(input, field, index);
    const classification = serverRefreshed ? "server-refreshed" : classify(baseValue, mineValue, serverValue);

    return {
      index,
      dataKey: field.dataKey,
      displayName: field.displayName,
      baseValue,
      mineValue,
      serverValue,
      classification,
      selectable: classification === "divergent",
    };
  });

  return {
    fields,
    divergentFields: fields.filter((field) => field.classification === "divergent"),
    latestServerRevision: input.latestServerRevision,
  };
}

export function applyStaleSaveReview(
  review: StaleSaveReview,
  choices: Readonly<Partial<Record<string, ConflictChoice>>>,
): ApplyStaleSaveReviewResult {
  const missingChoices = review.divergentFields
    .filter((field) => choices[field.dataKey] !== "mine" && choices[field.dataKey] !== "server")
    .map((field) => field.dataKey);

  if (missingChoices.length > 0) return { ok: false, missingChoices };

  const baselineValues = review.fields.map((field) => field.serverValue);
  const values = review.fields.map((field) => {
    switch (field.classification) {
      case "mine-only":
      case "identical-concurrent":
        return field.mineValue;
      case "divergent":
        return choices[field.dataKey] === "mine" ? field.mineValue : field.serverValue;
      case "unchanged":
      case "server-only":
      case "server-refreshed":
        return field.serverValue;
    }
  });

  return {
    ok: true,
    values,
    baselineValues,
    rowRevision: review.latestServerRevision,
    hasUnsavedChanges: values.some((value, index) => value !== baselineValues[index]),
  };
}
