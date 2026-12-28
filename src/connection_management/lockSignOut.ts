import { hasUnsavedCodes } from "../auth/two_factor/recoveryCopies.ts";
import type { ConnectionLock } from "./recovery.ts";

// Record buffers are kept for the same owner. Only edits that unmounting loses belong here.
export function lockSignOutReview(lock: ConnectionLock, generation: number, codes: string[], pageDirty: boolean, chatDirty: boolean) {
  if (lock === "none" || !(pageDirty || chatDirty || hasUnsavedCodes(codes))) return;
  return { lock, generation, codes, pageDirty, chatDirty };
}

export function sameLockReview(review: NonNullable<ReturnType<typeof lockSignOutReview>>, lock: ConnectionLock,
  generation: number, codes: string[]) {
  return review.lock === lock && review.generation === generation && review.codes === codes;
}
