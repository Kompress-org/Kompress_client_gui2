/**
 * A 64-bit ID, revision or version as the bridge sends it: decimal text. A JavaScript number
 * rounds above 2^53, so it is compared and sent back as it came and never goes through one.
 */
export type Int64 = string;

/** Whether `left` is a later revision of the same thing than `right`. */
export function isLaterRevision(left: Int64, right: Int64): boolean {
  return BigInt(left) > BigInt(right);
}

/**
 * How the contract writes that an ID is not there: not chosen yet, created by the server on save,
 * or no further page. As text it is truthy, so it is asked for with `hasId` and never by itself.
 */
export const NO_ID: Int64 = "0";

export function hasId(id: Int64 | null | undefined): boolean {
  return !!id && id !== NO_ID;
}

/** What a person typed as a whole number, or nothing when it is none or does not fit 64 bits. */
export function parseInt64(text: string): Int64 | undefined {
  if (!/^-?\d+$/.test(text)) return undefined;
  const value = BigInt(text);
  return BigInt.asIntN(64, value) === value ? value.toString() : undefined;
}
