/**
 * Splits a value for a middle ellipsis: the head is cut with `…` when the line runs out and the
 * tail always stays readable. The tail starts at a group boundary when one is close, so a grouped
 * IBAN keeps whole groups (`SK31 1200 0000 1987 4263 7541` keeps `4263 7541`).
 *
 * Used by the phone record form; the desktop record form is meant to adopt it too.
 */
export function middleEllipsisParts(text: string, tailLength = 8): [head: string, tail: string] {
  const chars = Array.from(text);
  let start = chars.length - Math.min(tailLength, Math.floor(chars.length / 2));
  for (let i = start - 1; i >= Math.max(1, start - 4); i--) {
    if (chars[i] === " ") {
      start = i + 1;
      break;
    }
  }
  return [chars.slice(0, start).join(""), chars.slice(start).join("")];
}
