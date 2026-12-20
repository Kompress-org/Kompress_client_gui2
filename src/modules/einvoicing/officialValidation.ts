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

export function sameReport(expected: OfficialValidation | null, actual: OfficialValidation | null) {
  if (expected === null) return actual === null;
  return validReport(expected) && validReport(actual) && expected.version === actual.version
    && expected.issues.length === actual.issues.length && expected.issues.every((issue, index) => {
      const other = actual.issues[index];
      return issue.layer === other.layer && issue.severity === other.severity && issue.rule_id === other.rule_id
        && issue.location === other.location && issue.message === other.message;
    });
}

/** The report saved at issue cannot replace today's check for delivery. */
export function permitsXml(check: Check) {
  const { official_validation: current, issued_official_validation: saved } = check;
  const passed = (report: OfficialValidation | null) =>
    validReport(report) && report.issues.every(issue => issue.severity === Severity.Warning);
  return check.issues.every(issue => issue.severity === Severity.Warning)
    && (saved === null || passed(saved))
    && ((current === null && saved === null) || passed(current));
}
