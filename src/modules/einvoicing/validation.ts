import type { Issue } from "./api";

export const Severity = { Error: 1, Warning: 2 } as const;
export type Severity = typeof Severity[keyof typeof Severity];
export type Findings = { issues: Issue[] };
