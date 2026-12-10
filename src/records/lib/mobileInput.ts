import type { InputHTMLAttributes } from "react";
import { temporalInputType } from "../../shared/temporal/temporal.ts";
import { semanticKindFor } from "./semantics.ts";
import type { FieldDefinition } from "./state.ts";

export type MobileInputProps = Pick<InputHTMLAttributes<HTMLInputElement>,
  "inputMode" | "enterKeyHint" | "autoCapitalize" | "autoCorrect" | "spellCheck" | "autoComplete">;

type MobileField = Pick<FieldDefinition, "dataType">;

// Codes typed as written: no autocorrect, no spelling marks, capitals on.
const CODE: MobileInputProps = { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false, autoComplete: "off" };
// Machine values with their own syntax: the keyboard must not rewrite them.
const LITERAL: MobileInputProps = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false, autoComplete: "off" };

const CODE_TYPES = new Set(["iban", "iban_country", "iban_bban", "iban_bank_identifier", "iban_branch_identifier", "currency", "phone_country"]);
const DIGIT_TYPES = new Set(["credit_card", "phone_extension"]);
const INTEGER_TYPES = new Set(["int", "integer", "bigint", "smallint", "serial", "bigserial"]);
const DECIMAL_TYPES = new Set(["numeric", "decimal", "money", "float", "double", "real"]);

/** Amounts and other numbers: typed on a number pad and, on phones, read right-aligned. */
export function isNumberDataType(dataType: string): boolean {
  const type = dataType.trim().toLowerCase();
  return INTEGER_TYPES.has(type) || DECIMAL_TYPES.has(type);
}

// iOS decimal and numeric keypads omit the minus sign, which blocks negative accounting entries.
function isAppleTouchDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /(iPhone|iPad|iPod)/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * The on-screen keyboard a record field asks a phone for. Enter moves to the next field (`next_field`),
 * which wraps to the first one, so every single-line field shows "next".
 */
export function mobileInputProps(def: MobileField, options?: { allowSignedNumericPad?: boolean }): MobileInputProps {
  const type = def.dataType.trim().toLowerCase();
  const kind = semanticKindFor(type);
  const enter: MobileInputProps = { enterKeyHint: "next" };
  // Dates are typed with `-` (`18-09-2026`), today words (`dnes`) and `T`/`:` for times; the
  // decimal and numeric pads have no `-` on iOS, so dates keep the full keyboard.
  if (temporalInputType(type) || kind === "jiff-time" || type === "duration" || type === "period") return { ...LITERAL, ...enter };
  if (kind === "phone" || type === "phone_calling_code") return { inputMode: "tel", autoComplete: "off", ...enter };
  if (kind === "email") return { inputMode: "email", ...LITERAL, ...enter };
  if (kind.startsWith("gtin-") || DIGIT_TYPES.has(type)) return { inputMode: "numeric", ...LITERAL, ...enter };
  if (CODE_TYPES.has(type)) return { ...CODE, ...enter };
  const allowSignedPad = options?.allowSignedNumericPad ?? !isAppleTouchDevice();
  if (INTEGER_TYPES.has(type)) return allowSignedPad ? { inputMode: "numeric", ...LITERAL, ...enter } : { ...LITERAL, ...enter };
  if (kind === "decimal" || DECIMAL_TYPES.has(type)) return allowSignedPad ? { inputMode: "decimal", ...LITERAL, ...enter } : { ...LITERAL, ...enter };
  return enter;
}

const LONG_TEXT_LENGTH = 80;
// Column names that hold prose. `text` itself is the only string column type, used for names and codes too.
const LONG_TEXT_NAME = /(?:^|[_\s-])(?:notes?|descriptions?|comments?|remarks?|memo|address(?:es)?|poznamk[aey]?|popis|komentare?|adresa|megjegyzes|leiras)(?:$|[_\s-])/i;

/** A text field better typed in a textarea: it already has lines, is long, or its column holds prose. */
export function isMultilineField(def: Pick<FieldDefinition, "dataType" | "dataKey" | "isLink" | "isAccountNumber" | "catalogReference">, value: string): boolean {
  if (def.dataType.trim().toLowerCase() !== "text" || def.isLink || def.isAccountNumber || def.catalogReference) return false;
  return value.includes("\n") || value.length > LONG_TEXT_LENGTH || LONG_TEXT_NAME.test(def.dataKey);
}
