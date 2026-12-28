import { requestConfirm, type ConfirmRequest } from "./confirmService.ts";

type IsCurrent = () => boolean;
export type ActionReview = ConfirmRequest | ((isCurrent: IsCurrent) => Promise<boolean>) | null;

/** Keep the same lock through preflight, confirmation and the write. */
export async function runGuardedAction(
  pending: { current: boolean },
  isCurrent: IsCurrent,
  review: ActionReview,
  action: (isCurrent: IsCurrent) => unknown,
): Promise<boolean> {
  if (pending.current || !isCurrent()) return false;
  pending.current = true;
  try {
    if (review) {
      const approved = await (typeof review === "function" ? review(isCurrent) : requestConfirm(review));
      if (!approved || !isCurrent()) return false;
    }
    await action(isCurrent);
    return true;
  } finally {
    pending.current = false;
  }
}
