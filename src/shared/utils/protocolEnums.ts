import { translate as uiMessage } from "@/i18n";
export const ManagedTableKind = {
  Dynamic: 1,
  SystemEditable: 2,
  SystemLocked: 3,
} as const;

export type ManagedTableKind = typeof ManagedTableKind[keyof typeof ManagedTableKind];

export function parseManagedTableKind(value: unknown): ManagedTableKind {
  switch (value) {
    case ManagedTableKind.Dynamic:
    case ManagedTableKind.SystemEditable:
    case ManagedTableKind.SystemLocked:
      return value;
    default:
      throw new Error(`Invalid managed table kind: ${String(value)}`);
  }
}

export const CatalogFeature = {
  WriteRows: 1,
  DeleteRows: 2,
  SaveRowVersions: 3,
  ColumnPresentation: 4,
  ColumnRequired: 5,
  ColumnFormVisibility: 6,
  ColumnOptionAliases: 7,
  RowDisplayColumns: 8,
  Validation: 9,
  Scripts: 10,
  AddColumns: 11,
  ReplaceDefinition: 12,
  Indexes: 13,
  DeleteTable: 14,
} as const;

export type CatalogFeature = typeof CatalogFeature[keyof typeof CatalogFeature];

export function supportsCatalogFeature(table: { catalog_features?: readonly number[] }, feature: CatalogFeature): boolean {
  return table.catalog_features?.includes(feature) === true;
}

export const ImportBatchStatus = {
  Running: 1,
  Succeeded: 2,
  Failed: 3,
} as const;

export type ImportBatchStatus = typeof ImportBatchStatus[keyof typeof ImportBatchStatus];

export function parseImportBatchStatus(value: unknown): ImportBatchStatus {
  switch (value) {
    case ImportBatchStatus.Running:
    case ImportBatchStatus.Succeeded:
    case ImportBatchStatus.Failed:
      return value;
    default:
      throw new Error(`Invalid import batch status: ${String(value)}`);
  }
}

export const ScriptDependencyKind = {
  ColumnAccess: 1,
  RelatedAggregate: 2,
  LedgerEffect: 3,
} as const;

export type ScriptDependencyKind = typeof ScriptDependencyKind[keyof typeof ScriptDependencyKind];

export function parseScriptDependencyKind(value: unknown): ScriptDependencyKind {
  switch (value) {
    case ScriptDependencyKind.ColumnAccess:
    case ScriptDependencyKind.RelatedAggregate:
    case ScriptDependencyKind.LedgerEffect:
      return value;
    default:
      throw new Error(uiMessage("ui-final-370569bd608d"));
  }
}

export const AggregateOperation = {
  Sum: 1,
  Min: 2,
  Max: 3,
  Count: 4,
  CountDistinct: 5,
  Any: 6,
  All: 7,
  CountRows: 8,
  Exists: 9,
} as const;

export type AggregateOperation = typeof AggregateOperation[keyof typeof AggregateOperation];

export function parseAggregateOperation(value: unknown): AggregateOperation {
  switch (value) {
    case AggregateOperation.Sum:
    case AggregateOperation.Min:
    case AggregateOperation.Max:
    case AggregateOperation.Count:
    case AggregateOperation.CountDistinct:
    case AggregateOperation.Any:
    case AggregateOperation.All:
    case AggregateOperation.CountRows:
    case AggregateOperation.Exists:
      return value;
    default:
      throw new Error(uiMessage("ui-final-b9b67538352b"));
  }
}

export const LedgerEffectOperation = {
  Add: 1,
  Subtract: 2,
  Boolean: 3,
} as const;

export type LedgerEffectOperation = typeof LedgerEffectOperation[keyof typeof LedgerEffectOperation];

export function parseLedgerEffectOperation(value: unknown): LedgerEffectOperation {
  switch (value) {
    case LedgerEffectOperation.Add:
    case LedgerEffectOperation.Subtract:
    case LedgerEffectOperation.Boolean:
      return value;
    default:
      throw new Error(uiMessage("ui-final-62966b7b4caf"));
  }
}

export function aggregateOperationLabel(operation: AggregateOperation): string {
  switch (operation) {
    case AggregateOperation.Sum: return "sum";
    case AggregateOperation.Min: return "min";
    case AggregateOperation.Max: return "max";
    case AggregateOperation.Count: return "count";
    case AggregateOperation.CountDistinct: return "count_distinct";
    case AggregateOperation.Any: return "any";
    case AggregateOperation.All: return "all";
    case AggregateOperation.CountRows: return "count_rows";
    case AggregateOperation.Exists: return "exists";
  }
}

export function ledgerEffectOperationLabel(operation: LedgerEffectOperation): string {
  switch (operation) {
    case LedgerEffectOperation.Add: return "add";
    case LedgerEffectOperation.Subtract: return "sub";
    case LedgerEffectOperation.Boolean: return "boolean";
  }
}

export const MoneyRounding = { None: 0, HalfUp: 1 } as const;
export type MoneyRounding = typeof MoneyRounding[keyof typeof MoneyRounding];

export function parseMoneyRounding(value: unknown): MoneyRounding {
  switch (value) {
    case MoneyRounding.None:
    case MoneyRounding.HalfUp:
      return value;
    default:
      throw new Error(uiMessage("ui-final-9bb9a3402724"));
  }
}

export function moneyRoundingLabel(value: MoneyRounding): string {
  switch (value) {
    case MoneyRounding.None: return "none";
    case MoneyRounding.HalfUp: return "half_up";
  }
}

export const DocumentDataChangeKind = { Generated: 1, UserAdjustment: 2 } as const;
export type DocumentDataChangeKind = typeof DocumentDataChangeKind[keyof typeof DocumentDataChangeKind];

export function parseDocumentDataChangeKind(value: unknown): DocumentDataChangeKind {
  switch (value) {
    case DocumentDataChangeKind.Generated:
    case DocumentDataChangeKind.UserAdjustment:
      return value;
    default:
      throw new Error(`Invalid document snapshot change kind: ${String(value)}`);
  }
}

export function documentDataChangeKindLabel(value: DocumentDataChangeKind): string {
  switch (value) {
    case DocumentDataChangeKind.Generated: return "generated";
    case DocumentDataChangeKind.UserAdjustment: return "user_adjustment";
  }
}

export { ScriptEnforcement, parseScriptEnforcement } from "@/scripts/lib/scriptEnforcement";
