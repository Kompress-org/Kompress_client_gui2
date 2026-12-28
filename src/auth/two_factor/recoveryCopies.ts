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

export function signOutDescription(codes: readonly string[], work: string, warning: (count: number) => string) {
  return [work, hasUnsavedCodes(codes) && warning(codes.length)].filter(Boolean).join(" ");
}

export async function reviewSignOut(codes: readonly string[], current: () => boolean, dirty: () => boolean,
  reviewWork: () => Promise<boolean>, reviewCodes: (dirty: boolean) => Promise<boolean>) {
  if (!current()) return false;
  if (!hasUnsavedCodes(codes)) return await reviewWork() && current();
  const work = dirty();
  return await reviewCodes(work) && current() && work === dirty();
}
