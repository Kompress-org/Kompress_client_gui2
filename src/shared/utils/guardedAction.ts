import { requestConfirm, type ConfirmRequest } from "./confirmService.ts";

type IsCurrent = () => boolean;
export type ActionReview = ConfirmRequest | ((isCurrent: IsCurrent) => Promise<boolean>) | null;

export async function runGuardedAction(
  isCurrent: IsCurrent,
  review: ActionReview,
  action: (isCurrent: IsCurrent) => unknown,
): Promise<boolean> {
  if (!isCurrent()) return false;
  if (review) {
    const approved = await (typeof review === "function" ? review(isCurrent) : requestConfirm(review));
    if (!approved || !isCurrent()) return false;
  }
  await action(isCurrent);
  return true;
}
