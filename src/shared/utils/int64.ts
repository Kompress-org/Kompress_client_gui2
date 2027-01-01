/**
 * A 64-bit ID, revision or version as the bridge sends it: decimal text. A JavaScript number
 * rounds above 2^53, so it is compared and sent back as it came and never goes through one.
 */
export type Int64 = string;

/** Whether `left` is a later revision of the same thing than `right`. */
export function isLaterRevision(left: Int64, right: Int64): boolean {
  return BigInt(left) > BigInt(right);
}
