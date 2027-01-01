import type { InvoiceProblem } from "./api";
import type { OfficialValidation } from "./local_validation/report";

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];
export type Findings = { problems: InvoiceProblem[]; official_validation?: OfficialValidation | null };
