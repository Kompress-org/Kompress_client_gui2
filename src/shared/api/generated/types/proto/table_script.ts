// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export type GetTableScriptsResponse = {
  scripts: StoredTableScript[];
};

export type ScriptDependency = {
  target_table: string;
  dependency_type: ScriptDependencyKind;
  column: string;
  via_table: string;
  link_column: string;
  name_in_script: string;
  presence_only: boolean;
  operation: ScriptDependencyOperation | null;
};

export const ScriptDependencyKind = { Unspecified: 0, ColumnAccess: 1, RelatedAggregate: 2, LedgerEffect: 3 } as const;
export type ScriptDependencyKind = (typeof ScriptDependencyKind)[keyof typeof ScriptDependencyKind];

export type ScriptDependencyOperation = { AggregateOperation: number } | { LedgerOperation: number };

export const ScriptEnforcement = { Strict: 0, Overridable: 1 } as const;
export type ScriptEnforcement = (typeof ScriptEnforcement)[keyof typeof ScriptEnforcement];

export type StoredTableScript = {
  id: Int64;
  target_column: string;
  target_column_type: string;
  script: string;
  description: string;
  dependencies: ScriptDependency[];
  enforcement: ScriptEnforcement;
  display_equation: string;
};

export type TableScriptResponse = {
  id: Int64;
  warnings: string;
};
