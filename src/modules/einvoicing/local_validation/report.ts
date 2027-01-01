import { Severity } from "../validation.ts";

export const OfficialLayer = { Xsd: 1, En16931: 2, Peppol: 3 } as const;
export type OfficialLayer = typeof OfficialLayer[keyof typeof OfficialLayer];
export type OfficialProblem = {
  layer: OfficialLayer; severity: Severity; rule_id: string; location: string; message: string;
};
export type OfficialValidation = { version: string; problems: OfficialProblem[] };
export const maxOfficialProblems = 100;

export function validReport(report: OfficialValidation | null): report is OfficialValidation {
  return !!report && typeof report.version === "string" && /^\d+\.\d+\.\d+$/.test(report.version)
    && Array.isArray(report.problems) && report.problems.length <= maxOfficialProblems
    && report.problems.every(problem => !!problem && Object.values(OfficialLayer).includes(problem.layer)
      && (problem.severity === Severity.Error || problem.severity === Severity.Warning)
      && typeof problem.location === "string" && typeof problem.rule_id === "string" && !!problem.rule_id.trim()
      && typeof problem.message === "string" && !!problem.message.trim());
}
