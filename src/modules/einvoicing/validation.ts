import type { Check } from "./api.ts";

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];

/** Only mandatory checks can prevent issue. The server validates delivery with the provider on Send. */
export function permitsXml(check: Check) {
  return check.issues.every(issue => issue.severity === Severity.Warning);
}
