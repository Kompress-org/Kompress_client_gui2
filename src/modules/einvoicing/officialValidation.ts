import type { Check } from "./api.ts";

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];
export const OfficialLayer = { Xsd: 1, En16931: 2, Peppol: 3 } as const;
export type OfficialLayer = typeof OfficialLayer[keyof typeof OfficialLayer];
export type OfficialIssue = {
  layer: OfficialLayer; severity: Severity; rule_id: string; location: string; message: string;
};
export type OfficialValidation = { version: string; issues: OfficialIssue[] };
export const maxOfficialIssues = 100;

export function validReport(report: OfficialValidation | null): report is OfficialValidation {
  return !!report && typeof report.version === "string" && /^\d+\.\d+\.\d+$/.test(report.version)
    && Array.isArray(report.issues) && report.issues.length <= maxOfficialIssues
    && report.issues.every(issue => !!issue && Object.values(OfficialLayer).includes(issue.layer)
      && (issue.severity === Severity.Error || issue.severity === Severity.Warning)
      && typeof issue.location === "string" && typeof issue.rule_id === "string" && !!issue.rule_id.trim()
      && typeof issue.message === "string" && !!issue.message.trim());
}

/** Only mandatory checks can prevent issue. The server validates delivery with the provider on Send. */
export function permitsXml(check: Check) {
  return check.issues.every(issue => issue.severity === Severity.Warning);
}
