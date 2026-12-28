// Keep the acknowledgement tied to the exact batch, including across panel remounts.
const retained = new WeakSet<readonly string[]>();

export function markCodesSaved(codes: readonly string[]) {
  retained.add(codes);
}

export function noteCodesCopied(codes: readonly string[], selection: string) {
  if (selection.replaceAll("\r\n", "\n").trim() === codes.join("\n")) markCodesSaved(codes);
}

export function hasUnsavedCodes(codes: readonly string[]) {
  return codes.length > 0 && !retained.has(codes);
}
