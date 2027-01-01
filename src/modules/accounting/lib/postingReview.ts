import { ConnectionErrorCode, grpcErrorCode } from "../../../connection_management/recovery.ts";
import type { ReviewedPosting } from "./postingTemplates.ts";

/** One intended posting. The server returns its first result for every further attempt under the same ID. */
export type PostingOperation = { values: string; id: string; createdAt: string };

/**
 * The operation of these values. It survives an answer that got lost and a new preview of the
 * same values, so posting them again cannot post them twice. Other values are another operation.
 */
export function postingOperation(
  current: PostingOperation | null, posting: Omit<ReviewedPosting, "reviewToken">, create: () => Omit<PostingOperation, "values">,
): PostingOperation {
  const values = JSON.stringify([posting.templateId, posting.document, posting.date, Object.entries(posting.inputs).sort(([a], [b]) => a < b ? -1 : 1)]);
  return current?.values === values ? current : { values, ...create() };
}

/**
 * Whether the server refused the posting for the state it is in now. Nothing was posted then, and
 * the rows on screen have to be previewed again. After a lost connection the preview has to stay:
 * the rows may be posted already, and only the same review answers for them.
 */
export function needsNewPreview(cause: unknown): boolean {
  const code = grpcErrorCode(cause);
  return code === ConnectionErrorCode.FailedPrecondition || code === ConnectionErrorCode.Aborted;
}
