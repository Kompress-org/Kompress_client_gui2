import type { RowRevision } from "@/records/lib/rowRevision";
import { translate as tr } from "@/i18n";
import { hasManualValue, overrideModeChanged, type ValueOverrideEntry, type ValueOverrideState } from "./computedScripts.ts";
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
  mineOverrides?: ValueOverrideState;
  serverOverrides?: ValueOverrideState;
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
  override?: { mine?: ValueOverrideEntry; server: ValueOverrideEntry; automatic: "copied" | "calculated" };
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
  valueOverrides?: ValueOverrideState;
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

function classify(baseValue: string, mineValue: string, serverValue: string, override: StaleSaveReviewField["override"]): Exclude<ConflictClassification, "server-refreshed"> {
  const baseManual = override?.mine?.baseline === "manual";
  const mineManual = hasManualValue(override?.mine);
  const serverManual = hasManualValue(override?.server);
  const mineChanged = mineValue !== baseValue || mineManual !== baseManual;
  const serverChanged = serverValue !== baseValue || serverManual !== baseManual;

  if (!mineChanged && !serverChanged) return "unchanged";
  if (!mineChanged) return "server-only";
  if (!serverChanged) return "mine-only";
  if (mineValue === serverValue && mineManual === serverManual) return "identical-concurrent";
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
    const server = input.serverOverrides?.[field.dataKey];
    const override: StaleSaveReviewField["override"] = server ? {
      mine: input.mineOverrides?.[field.dataKey], server, automatic: field.linkedValue?.overridable ? "copied" : "calculated",
    } : undefined;
    const classification = serverRefreshed ? "server-refreshed" : classify(baseValue, mineValue, serverValue, override);

    return {
      index,
      dataKey: field.dataKey,
      displayName: field.displayName,
      baseValue,
      mineValue,
      serverValue,
      classification,
      selectable: classification === "divergent",
      override,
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
  const valueOverrides: ValueOverrideState = Object.create(null);
  const values = review.fields.map((field) => {
    if (field.override) {
      const { mine, server } = field.override;
      const keepMine = field.classification === "mine-only"
        || (field.classification === "divergent" && choices[field.dataKey] === "mine");
      // A server choice (including an identical concurrent change) sends no write on retry.
      if (!keepMine) {
        valueOverrides[field.dataKey] = server;
      } else {
        const intent = !mine || mine.intent === "omitted" ? "automatic" : mine.intent;
        valueOverrides[field.dataKey] = {
          ...mine, intent, baseline: server.baseline, savedExpected: server.savedExpected,
          expected: intent === "manual" ? server.expected ?? field.serverValue : mine?.expected,
        };
      }
    }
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
    ...(Object.keys(valueOverrides).length ? { valueOverrides } : {}),
    hasUnsavedChanges: values.some((value, index) => value !== baselineValues[index])
      || Object.values(valueOverrides).some(overrideModeChanged),
  };
}
