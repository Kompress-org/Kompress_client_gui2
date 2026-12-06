export type AccountNumberEdit = {
  display: string;
  caret: number | null;
  canonical: string | null;
};

const DIGITS_ONLY = /^[0-9]+$/;
const DIGITS_AND_SLASH = /^[0-9/]+$/;

/** Formats a stored account number with a `/` after the first 3 digits. */
export function formatAccountNumberDisplay(value: string): string {
  if (!value) return "";
  if (DIGITS_ONLY.test(value)) {
    return value.length > 3 ? `${value.slice(0, 3)}/${value.slice(3)}` : value;
  }
  if (DIGITS_AND_SLASH.test(value)) {
    const digits = value.replace(/\//g, "");
    if (digits.length > 3) return `${digits.slice(0, 3)}/${digits.slice(3)}`;
    if (digits.length === 3 && value.endsWith("/")) return `${digits}/`;
    if (digits.length > 0) return digits;
  }
  return value;
}

/** Returns the canonical value corresponding to an input draft for prop sync. */
export function accountNumberDraftCanonical(draft: string): string {
  if (draft === "") return "";
  if (DIGITS_AND_SLASH.test(draft)) {
    const digits = draft.replace(/\//g, "");
    if (digits.length > 0) return digits;
  }
  return draft;
}

/**
 * Formats an account number while editing: automatically inserts `/` right
 * after 3 digits, absorbs duplicate slashes, and preserves the caret position.
 */
export function editAccountNumberDraft(
  prevDisplay: string,
  rawInput: string,
  selectionStart: number | null,
): AccountNumberEdit {
  if (rawInput === "") return { display: "", caret: selectionStart === null ? null : 0, canonical: "" };
  if (!DIGITS_AND_SLASH.test(rawInput)) {
    return { display: rawInput, caret: selectionStart, canonical: null };
  }
  const digits = rawInput.replace(/\//g, "");
  if (digits.length === 0) {
    return { display: rawInput, caret: selectionStart, canonical: null };
  }
  const prevDigits = prevDisplay.replace(/[^0-9]/g, "");
  let display: string;
  if (digits.length > 3) {
    display = `${digits.slice(0, 3)}/${digits.slice(3)}`;
  } else if (digits.length === 3) {
    display = prevDigits.length < 3 || rawInput.endsWith("/") ? `${digits}/` : digits;
  } else {
    display = digits;
  }

  let caret: number | null = null;
  if (selectionStart !== null) {
    const beforeCaret = rawInput.slice(0, selectionStart);
    const digitsBefore = beforeCaret.replace(/\//g, "").length;
    if (display.length <= 3 || digitsBefore < 3) {
      caret = digitsBefore;
    } else if (digitsBefore > 3) {
      caret = digitsBefore + 1;
    } else {
      caret = display.length === 4 || beforeCaret.includes("/") ? 4 : 3;
    }
  }

  return { display, caret, canonical: digits };
}
