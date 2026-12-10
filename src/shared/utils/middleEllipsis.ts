/**
 * Splits a value for a middle ellipsis: the head is cut with `…` when the line runs out and the
 * tail always stays readable. The tail starts at a word or group boundary when one is close, so a
 * grouped IBAN keeps whole groups (`SK31 1200 0000 1987 4263 7541` keeps `4263 7541`) and prose
 * keeps whole words. Line breaks read
 * as spaces, since the parts are shown on one line.
 *
 * Used by the phone record form; the desktop record form is meant to adopt it too.
 */
export function middleEllipsisParts(text: string, tailLength = 8): [head: string, tail: string] {
  const chars = Array.from(text.replace(/[^\S\r\n]*(?:\r\n?|\n)\s*/g, " "));
  let start = chars.length - Math.min(tailLength, Math.floor(chars.length / 2));
  // A word boundary up to four characters before the cut, or failing that just after it.
  const before = chars.slice(Math.max(1, start - 4), start).lastIndexOf(" ");
  const after = chars.slice(start, Math.min(chars.length - 1, start + 4)).indexOf(" ");
  if (before >= 0) start = Math.max(1, start - 4) + before + 1;
  else if (after >= 0) start += after + 1;
  return [chars.slice(0, start).join(""), chars.slice(start).join("")];
}
