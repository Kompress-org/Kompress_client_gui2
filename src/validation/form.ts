import { translate as tr } from "@/i18n";
import type { FieldValidation, PbPatternRule } from "@/records/lib/validation";

/** The inputs of the validation settings, as they are typed. */
export type ValidationForm = {
  minimum: string;
  maximum: string;
  warnAt: string;
  countMode: string;
  allowedValues: string;
  maskPattern: string;
  maskInputChar: string;
  maskTemplateChar: string;
  patternRules: string;
  patternDescription: string;
  required: boolean;
  allowEmpty: boolean;
  caseInsensitive: boolean;
  externalValidation: boolean;
  locked: boolean;
};

/** The line of a rule that `parsePatternRules` reads back. */
function patternRuleText({ position, constraint }: PbPatternRule): string {
  const place = position?.kind === 4 ? (position.positions ?? []).join(",")
    : position?.kind === 3 ? `${position.start ?? 0}+`
    : position?.kind === 2 ? `${position.start ?? 0}-${position.end ?? 0}`
    : `${position?.single ?? 0}`;
  const check = constraint?.kind === 1 ? "alphabetic"
    : constraint?.kind === 2 ? "numeric"
    : constraint?.kind === 3 ? "alphanumeric"
    : constraint?.kind === 4 ? `exact=${constraint.exact ?? ""}`
    : constraint?.kind === 5 ? `one-of=${(constraint.one_of ?? []).join(",")}`
    : `regex=${constraint?.regex ?? ""}`;
  return `${place} | ${check}`;
}

function parsePatternRules(text: string): PbPatternRule[] {
  return text.split("\n").map((s) => s.trim()).filter(Boolean).map((line, idx) => {
    const sep = line.indexOf("|"); if (sep === -1) throw new Error(tr("dynamic-pattern-line-value1-needs-position-constraint", { value1: idx + 1 }));
    const posRaw = line.slice(0, sep).trim();
    const consRaw = line.slice(sep + 1).trim();
    // position
    let position: PbPatternRule["position"];
    if (posRaw.endsWith("+")) position = { kind: 3, start: Number(posRaw.slice(0, -1)) };
    else if (posRaw.includes(",")) position = { kind: 4, positions: posRaw.split(",").map((x) => Number(x.trim())) };
    else if (posRaw.includes("-")) { const [a, b] = posRaw.split("-").map((x) => Number(x.trim())); if (a > b) throw new Error(tr("msg-a-pattern-range-cannot-end-before-it-starts")); position = { kind: 2, start: a, end: b }; }
    else position = { kind: 1, single: Number(posRaw) };
    // constraint
    const low = consRaw.toLowerCase();
    let constraint: PbPatternRule["constraint"];
    if (low === "alphabetic") constraint = { kind: 1 };
    else if (low === "numeric") constraint = { kind: 2 };
    else if (low === "alphanumeric") constraint = { kind: 3 };
    else if (low.startsWith("exact=")) constraint = { kind: 4, exact: consRaw.slice(6) };
    else if (low.startsWith("one-of=")) constraint = { kind: 5, one_of: consRaw.slice(7).split(",").map((s) => s.trim()).filter(Boolean) };
    else if (low.startsWith("regex=")) constraint = { kind: 6, regex: consRaw.slice(6) };
    else throw new Error(tr("dynamic-invalid-pattern-constraint-consraw", { consRaw: consRaw }));
    // The request needs every number and list, also those that this kind does not use.
    return { position: { single: 0, start: 0, end: 0, positions: [], ...position }, constraint: { one_of: [], ...constraint } };
  });
}

/** How a stored rule is shown in the inputs. A column without one starts with the defaults. */
export function storedForm(stored: FieldValidation | undefined): ValidationForm {
  const limits = stored?.limits;
  const allowed = stored?.allowed_values;
  const mask = stored?.mask;
  return {
    minimum: limits?.min ? String(limits.min) : "",
    maximum: limits?.max ? String(limits.max) : "",
    warnAt: limits?.warn_at != null ? String(limits.warn_at) : "",
    countMode: limits?.count_mode === 2 ? "bytes" : limits?.count_mode === 3 ? "display-width" : "chars",
    allowedValues: (allowed?.values ?? []).join(", "),
    maskPattern: mask?.pattern ?? "",
    maskInputChar: mask?.input_char ?? "#",
    maskTemplateChar: mask?.template_char ?? "",
    patternRules: (stored?.pattern?.rules ?? []).map(patternRuleText).join("\n"),
    patternDescription: stored?.pattern?.description ?? "",
    required: !!stored?.required,
    allowEmpty: !!allowed?.allow_empty,
    caseInsensitive: !!allowed?.case_insensitive,
    externalValidation: !!stored?.external_validation_enabled,
    locked: !!stored?.locked,
  };
}

/** `next` with every input that was changed since the form showed `shown`, so nothing typed is lost. */
export function keepEdits(form: ValidationForm, shown: ValidationForm, next: ValidationForm): ValidationForm {
  const edits = Object.entries(form).filter(([key, value]) => value !== shown[key as keyof ValidationForm]);
  return { ...next, ...Object.fromEntries(edits) };
}

/**
 * The rule to save. A save replaces the whole rule, so what the inputs cannot show exactly, such as
 * an allowed value with a comma or how a mask is stored, is taken from `stored` while it is unchanged.
 */
export function formValidation(dataKey: string, form: ValidationForm, stored: FieldValidation | undefined): FieldValidation {
  const shown = storedForm(stored);
  const num = (v: string, label: string) => {
    const t = v.trim(); if (!t) return undefined;
    const n = Number(t); if (!Number.isInteger(n) || n < 0) throw new Error(tr("dynamic-label-must-be-a-non-negative-integer", { label: label }));
    return n;
  };
  const min = num(form.minimum, tr("validation-minimum")) ?? 0;
  const max = num(form.maximum, tr("validation-maximum")) ?? 0;
  if (max > 0 && min > max) throw new Error(tr("msg-minimum-cannot-exceed-maximum"));
  const warn = num(form.warnAt, tr("validation-warning-threshold"));
  const limits = (min > 0 || max > 0 || warn != null) ? {
    min, max, warn_at: warn,
    count_mode: form.countMode === "bytes" ? 2 : form.countMode === "display-width" ? 3 : 1,
  } : undefined;

  const allowed = form.allowedValues === shown.allowedValues ? stored?.allowed_values?.values ?? []
    : form.allowedValues.split(",").map((s) => s.trim()).filter(Boolean);
  const allowed_values = allowed.length ? { values: allowed, allow_empty: form.allowEmpty, case_insensitive: form.caseInsensitive } : undefined;

  const mask = form.maskPattern.trim() ? {
    pattern: form.maskPattern.trim(),
    input_char: form.maskInputChar.trim(),
    template_char: form.maskTemplateChar.trim() || undefined,
    storage_mode: stored?.mask?.storage_mode,
  } : undefined;
  if (mask && mask.input_char.length !== 1) throw new Error(tr("msg-a-display-mask-needs-exactly-one-input-character"));

  // A description without rules is the guide of the column. It checks nothing.
  const rules = form.patternRules === shown.patternRules ? stored?.pattern?.rules ?? [] : parsePatternRules(form.patternRules);
  const description = form.patternDescription.trim() || undefined;
  const pattern = rules.length || description ? { rules, description } : undefined;

  return {
    data_key: dataKey,
    limits,
    pattern,
    allowed_values,
    external_validation_enabled: form.externalValidation,
    mask,
    required: form.required,
    locked: form.locked,
  };
}
