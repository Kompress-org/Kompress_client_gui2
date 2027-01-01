// Characters that take part in an address without being seen in it: blanks, control and bidi characters, and everything
// Unicode lets a font leave out. The server has the same list in `src/column_types/email_address.rs`, and the terminal
// client in `tui-canvas/src/email_address/mod.rs`.
const BLANK_OR_INVISIBLE =
  /[\p{White_Space}\p{Cc}\u{AD}\u{34F}\u{61C}\u{115F}-\u{1160}\u{17B4}-\u{17B5}\u{180B}-\u{180F}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2060}-\u{206F}\u{2800}\u{3164}\u{FE00}-\u{FE0F}\u{FEFF}\u{FFA0}\u{FFF0}-\u{FFFB}\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/u;

/** Loose check of the shape, the server decides the rest. An address that hides a character could look exactly like another. */
export function isEmailAddress(value: string): boolean {
  return !BLANK_OR_INVISIBLE.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
