import type { Check } from "./api.ts";

export const ProviderCheck = { Unspecified: 0, Passed: 1, Failed: 2, Unavailable: 3 } as const;
export type ProviderCheck = typeof ProviderCheck[keyof typeof ProviderCheck];

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];

export type Findings = Pick<Check, "issues" | "provider_findings_omitted">;

export function hasFindings(check: Findings) {
  return check.issues.length > 0 || check.provider_findings_omitted > 0;
}

export function permitsXml(check: Check) {
  return check.provider_check !== ProviderCheck.Failed && check.issues.every(issue => issue.severity === Severity.Warning);
}
