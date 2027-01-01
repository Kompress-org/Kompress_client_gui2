import type { OwnerMovePreview } from "../../shared/api/generated/types/desktop/record_review.ts";
import { readCommandError } from "../../shared/api/commandError.ts";

export type { OwnerMovePreview };

// A command that is reviewed first answers in two ways. With an empty token it only previews.
const isPreview = (answer: object): answer is OwnerMovePreview => "preview_token" in answer && "hidden_records" in answer;

/** The answer to the empty token. */
export function previewed(answer: object): OwnerMovePreview {
  if (!isPreview(answer)) throw { message_key: "error-invalid-server-data" };
  return answer;
}

/** The answer after the change was made. */
export function completed<T extends object>(answer: T | OwnerMovePreview): T {
  if (isPreview(answer)) throw { message_key: "error-invalid-server-data" };
  return answer as T;
}

export async function saveWithReview<T>(actions: {
  save: (token: string | null) => Promise<T>;
  preview: () => Promise<OwnerMovePreview>;
  confirm: (preview: OwnerMovePreview) => Promise<boolean>;
}): Promise<T | null> {
  try {
    return await actions.save(null);
  } catch (error) {
    if (readCommandError(error)?.kind !== "review-required") throw error;
  }
  const preview = await actions.preview();
  if (!await actions.confirm(preview) || !preview.preview_token) return null;
  return actions.save(preview.preview_token);
}

export function moveReviewStatus(previews: readonly OwnerMovePreview[]) {
  const targets = new Set<string>();
  let overlap = false;
  for (const preview of previews) {
    for (const target of preview.records) {
      const key = JSON.stringify([target.table_name, target.id]);
      if (targets.has(key)) overlap = true;
      targets.add(key);
    }
  }
  // Independent writes cannot promise a combined result for a shared record.
  const blocked = overlap || previews.some(move => !move.preview_token || move.records.some(row => row.blocked_columns.length));
  return { overlap, blocked };
}
