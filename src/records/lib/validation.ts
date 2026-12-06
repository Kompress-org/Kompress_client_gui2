import { translate as tr } from "@/i18n";
// Port of `client/src/pages/forms/validation.rs` + `tui_pages::canvas::ValidationConfig` pre-save path.
// Browser-only, no native deps. Keeps the same FieldValidation wire shape and
// the same pre-save rejection messages the TUI shows when `validate_form_before_save` fails.

export type CountMode = "chars" | "bytes" | "display_width";

export type PbCharacterLimits = {
  min: number;
  max: number;
  warn_at?: number | null;
  count_mode: number; // PbCountMode: 0 Unspecified, 1 Chars, 2 Bytes, 3 DisplayWidth
};

export type PbPatternPosition = {
  kind: number; // PatternPositionKind
  single?: number;
  start?: number;
  end?: number;
  positions?: number[];
};

export type PbCharacterConstraint = {
  kind: number; // CharacterConstraintKind
  exact?: string | null;
  one_of?: string[];
  regex?: string | null;
};

export type PbPatternRule = {
  position?: PbPatternPosition | null;
  constraint?: PbCharacterConstraint | null;
};

export type PbPatternRules = {
  rules: PbPatternRule[];
  description?: string | null;
};

export type PbAllowedValues = {
  values: string[];
  allow_empty: boolean;
  case_insensitive: boolean;
};

export type PbDisplayMask = {
  pattern: string;
  input_char: string;
  template_char?: string | null;
  storage_mode?: number | null; // MaskStorageMode: 0 Raw, 1 Formatted
};

export type FieldValidation = {
  data_key: string;
  limits?: PbCharacterLimits | null;
  pattern?: PbPatternRules | null;
  allowed_values?: PbAllowedValues | null;
  external_validation_enabled?: boolean;
  mask?: PbDisplayMask | null;
  required: boolean;
  required_by?: string[];
  locked: boolean;
};

// ── helpers ─────────────────────────────────────────────────────────────────

function singleCharacter(value: string): string | null {
  const chars = Array.from(value);
  if (chars.length !== 1) return null;
  return chars[0];
}

function countText(text: string, countMode: number): number {
  // PbCountMode: 0 Unspecified -> Chars
  if (countMode === 2) {
    // Bytes — UTF-8 byte length
    return new TextEncoder().encode(text).length;
  }
  if (countMode === 3) {
    // DisplayWidth — approximate: ASCII 1, CJK/wide 2
    let width = 0;
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0;
      // Simplistic wide detection: CJK Unified, Hangul, Fullwidth
      const isWide =
        (cp >= 0x1100 && cp <= 0x115f) ||
        (cp >= 0x2e80 && cp <= 0xa4cf) ||
        (cp >= 0xac00 && cp <= 0xd7a3) ||
        (cp >= 0xf900 && cp <= 0xfaff) ||
        (cp >= 0xfe10 && cp <= 0xfe19) ||
        (cp >= 0xfe30 && cp <= 0xfe6f) ||
        (cp >= 0xff00 && cp <= 0xff60) ||
        (cp >= 0xffe0 && cp <= 0xffe6);
      width += isWide ? 2 : 1;
    }
    return width;
  }
  return Array.from(text).length;
}

export type ValidationDiagnostic = { level: "error" | "warning"; message: string };

/** Advisory warning when value reaches the validation warn_at threshold — mirrors canvas CharacterLimits warning. */
export function getValidationWarning(
  field: { dataKey: string; dataType: string },
  rawValue: string,
  validation: FieldValidation,
): string | null {
  const limits = validation.limits;
  if (!limits?.warn_at || limits.warn_at <= 0) return null;
  if (field.dataType.toLowerCase() !== "text") return null;
  if (rawValue === "" || (validation.required && rawValue.trim() === "")) return null;
  if (validateFieldValue(field, rawValue, validation) !== null) return null; // error outranks warning
  const count = countText(rawValue, limits.count_mode);
  if (count >= limits.warn_at) {
    const maxLabel = limits.max > 0 ? String(limits.max) : "—";
    return tr("ui-approaching-limit-count-maxlabel-characters-warning-at-", { count: count, maxLabel: maxLabel, warn_at: limits.warn_at });
  }
  return null;
}

type CompiledMask = {
  rawSlotCount: number;
  literalChars: Set<string>;
  storageMode: number; // 0 Raw, 1 Formatted
};

function compileMask(mask: PbDisplayMask): CompiledMask | null {
  const inputChar = singleCharacter(mask.input_char);
  if (!inputChar) return null;
  let rawSlotCount = 0;
  const literalChars = new Set<string>();
  for (const ch of mask.pattern) {
    if (ch === inputChar) rawSlotCount += 1;
    else literalChars.add(ch);
  }
  const storageMode = mask.storage_mode ?? 0;
  return { rawSlotCount, literalChars, storageMode };
}

function positionMatches(index: number, position: PbPatternPosition): boolean {
  switch (position.kind) {
    case 0: return false; // Unspecified
    case 1: return index === (position.single ?? 0); // Single
    case 2: return index >= (position.start ?? 0) && index <= (position.end ?? 0); // Range
    case 3: return index >= (position.start ?? 0); // From
    case 4: return (position.positions ?? []).includes(index); // Multiple
    default: return false;
  }
}

function constraintAccepts(ch: string, constraint: PbCharacterConstraint): boolean {
  switch (constraint.kind) {
    case 0: return false;
    case 1: return /^\p{L}$/u.test(ch); // Alphabetic — mirrors Rust ch.is_alphabetic()
    case 2: return ch >= "0" && ch <= "9"; // Numeric — mirrors Rust ch.is_ascii_digit()
    case 3: return /^\p{L}$/u.test(ch) || (ch >= "0" && ch <= "9"); // Alphanumeric — Rust is_alphabetic || is_ascii_digit
    case 4: {
      const expected = singleCharacter(constraint.exact ?? "");
      return expected !== null && ch === expected;
    }
    case 5: {
      const allowed = (constraint.one_of ?? []).map(singleCharacter).filter((c): c is string => c !== null);
      return allowed.includes(ch);
    }
    case 6: {
      try {
        const re = new RegExp(constraint.regex ?? "");
        return re.test(ch);
      } catch {
        return false;
      }
    }
    default: return false;
  }
}

// ── per-field validation — mirrors `validate_field_value` ──────────────────

function validateEmptyValue(dataKey: string, validation: FieldValidation): string | null {
  if (validation.required) {
    return tr("ui-validation-failed-for-column-datakey-value-is-required", { dataKey: dataKey });
  }
  if (validation.allowed_values && !validation.allowed_values.allow_empty) {
    return tr("ui-validation-failed-for-column-datakey-empty-value-is-not", { dataKey: dataKey });
  }
  return null;
}

function validateMaskedRawValue(dataKey: string, rawValue: string, compiled: CompiledMask): string | null {
  if (Array.from(rawValue).length > compiled.rawSlotCount) {
    return tr("ui-validation-failed-for-column-datakey-value-exceeds-mask", { dataKey: dataKey, rawSlotCount: compiled.rawSlotCount });
  }
  if (compiled.storageMode !== 1) {
    for (const ch of rawValue) {
      if (compiled.literalChars.has(ch)) {
        return tr("ui-validation-failed-for-column-datakey-value-contains-mas", { dataKey: dataKey, ch: ch });
      }
    }
  }
  return null;
}

function validatePatternRules(dataKey: string, rawValue: string, patternRules: PbPatternRules): string | null {
  const rawChars = Array.from(rawValue);
  for (const rule of patternRules.rules) {
    const position = rule.position;
    const constraint = rule.constraint;
    if (!position || !constraint) continue;
    for (let index = 0; index < rawChars.length; index++) {
      if (!positionMatches(index, position)) continue;
      if (!constraintAccepts(rawChars[index], constraint)) {
        return tr("ui-validation-failed-for-column-datakey-character-value2-a", { dataKey: dataKey, value2: rawChars[index], index: index });
      }
    }
  }
  return null;
}

export function validateFieldValue(
  field: { dataKey: string; dataType: string },
  rawValue: string,
  validation: FieldValidation,
): string | null {
  // Frontend policy: whitespace-only required input is empty.
  if (rawValue === "" || (validation.required && rawValue.trim() === "")) {
    return validateEmptyValue(field.dataKey, validation);
  }

  // Only TEXT fields carry limits/pattern/mask semantics — same as Rust guard.
  if (field.dataType.toLowerCase() !== "text") {
    return null;
  }

  if (validation.mask) {
    const compiled = compileMask(validation.mask);
    if (compiled) {
      const err = validateMaskedRawValue(field.dataKey, rawValue, compiled);
      if (err) return err;
    }
  }

  if (validation.limits) {
    const limits = validation.limits;
    const count = countText(rawValue, limits.count_mode);
    if (limits.min > 0 && count < limits.min) {
      return tr("ui-validation-failed-for-column-datakey-value-is-shorter-t", { dataKey: field.dataKey, min: limits.min });
    }
    if (limits.max > 0 && count > limits.max) {
      return tr("ui-validation-failed-for-column-datakey-value-exceeds-the-", { dataKey: field.dataKey, max: limits.max });
    }
  }

  if (validation.pattern) {
    const err = validatePatternRules(field.dataKey, rawValue, validation.pattern);
    if (err) return err;
  }

  if (validation.allowed_values) {
    const allowed = validation.allowed_values;
    const matches = allowed.case_insensitive
      ? allowed.values.some((v) => v.toLowerCase() === rawValue.toLowerCase())
      : allowed.values.includes(rawValue);
    if (!matches) {
      return tr("ui-validation-failed-for-column-datakey-value-is-not-one-o", { dataKey: field.dataKey });
    }
  }

  return null;
}

// ── form-level — mirrors `validate_form_before_save` + `build_form_validation_set` ──

export type FieldDefinitionLike = { dataKey: string; dataType: string };

export function buildFormValidationSet(
  fields: FieldDefinitionLike[],
  validations: FieldValidation[],
): { perField: Array<FieldValidation | null> } {
  const perField: Array<FieldValidation | null> = fields.map(() => null);
  const indexByKey = new Map<string, number>();
  fields.forEach((field, index) => indexByKey.set(field.dataKey, index));

  for (let validation of validations) {
    const index = indexByKey.get(validation.data_key);
    if (index === undefined) continue;
    // Masks on automatic Jiff fields are ignored — same as Rust.
    const dataType = fields[index].dataType.toLowerCase();
    const isJiff = dataType === "date" || dataType === "time" || dataType === "datetime" || dataType === "instant" || dataType.includes("timestamp");
    if (isJiff && validation.mask) {
      validation = { ...validation, mask: null };
    }
    perField[index] = validation;
  }

  return { perField };
}

export function validateFormBeforeSave(
  fields: FieldDefinitionLike[],
  values: string[],
  validations: Array<FieldValidation | null>,
): string | null {
  for (let index = 0; index < fields.length; index++) {
    const validation = validations[index];
    if (!validation) continue;
    const field = fields[index];
    const rawValue = values[index] ?? "";
    const err = validateFieldValue(field, rawValue, validation);
    if (err) return err;
  }
  return null;
}

// ── display mask helpers for the editor (mirrors DisplayMask template) ─────

export function applyDisplayMask(rawValue: string, mask: PbDisplayMask): string {
  const inputChar = singleCharacter(mask.input_char);
  if (!inputChar || !mask.pattern) return rawValue;
  const templateChar = singleCharacter(mask.template_char ?? "") ?? " ";
  const rawChars = Array.from(rawValue);
  let rawIndex = 0;
  let out = "";
  for (const ch of mask.pattern) {
    if (ch === inputChar) {
      out += rawIndex < rawChars.length ? rawChars[rawIndex++] : templateChar;
    } else {
      out += ch;
    }
  }
  // Append overflow raw chars if any (should not happen if validated)
  if (rawIndex < rawChars.length) out += rawChars.slice(rawIndex).join("");
  return out;
}

export function stripDisplayMask(displayValue: string, mask: PbDisplayMask): string {
  const inputChar = singleCharacter(mask.input_char);
  if (!inputChar) return displayValue;
  const literals = new Set(Array.from(mask.pattern).filter((ch) => ch !== inputChar));
  return Array.from(displayValue).filter((ch) => !literals.has(ch)).join("");
}
