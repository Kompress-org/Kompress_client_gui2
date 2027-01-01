import type { BlueprintSource } from "./blueprintDraft.ts";

export type BlueprintTablePart = 5 | 6 | 7 | 8 | 9;
export type BlueprintColumnDifference = {
  column: string; blueprint_type?: string | null; stored_type?: string | null;
  options_differ: boolean; other_settings_differ: boolean;
};
export type BlueprintTableDifferences = {
  only_in_blueprint: string[]; only_stored: string[]; changed_columns: BlueprintColumnDifference[];
  column_order_differs: boolean; other_parts: BlueprintTablePart[];
};
export const BlueprintAction = { Create: 1, Reuse: 2, Add: 3, Enable: 4, Conflict: 5 } as const;
export type BlueprintAction = typeof BlueprintAction[keyof typeof BlueprintAction];
const actionLabelKeys: Record<number, string> = {
  [BlueprintAction.Create]: "blueprint-action-create", [BlueprintAction.Reuse]: "blueprint-action-reuse",
  [BlueprintAction.Add]: "blueprint-action-add", [BlueprintAction.Enable]: "blueprint-action-enable",
  [BlueprintAction.Conflict]: "blueprint-action-conflict",
};
/** Nothing for an action this version does not know yet. */
export function blueprintActionLabelKey(action: number): string | undefined {
  return actionLabelKeys[action];
}
export type BlueprintImportAction = { action: BlueprintAction; resource: string; detail: string; differences?: BlueprintTableDifferences | null };

export type BlueprintTableRef = { name: string; global: boolean };
export type BlueprintCopySuggestion = {
  table: BlueprintTableRef | null;
  column: string;
  link_column: string;
  source_table: BlueprintTableRef | null;
  source_column: string;
  overridable: boolean;
};

export type PlanProfileBlueprintImportResponse = {
  can_import: boolean;
  plan_sha256: string;
  actions: BlueprintImportAction[];
  copy_suggestions: BlueprintCopySuggestion[];
};

export type BlueprintPlanReview = {
  filePath: string;
  payload: { target_profile_name: string; blueprint_json: string; keep_existing_tables: BlueprintTableRef[] };
  plan: PlanProfileBlueprintImportResponse;
};

/** Advice and the approval hash belong to the same reviewed file and destination. */
export function currentBlueprintPlan(
  review: BlueprintPlanReview | null, source: Pick<BlueprintSource, "filePath" | "blueprint"> | null,
  target: string, keepExisting: BlueprintTableRef[],
): PlanProfileBlueprintImportResponse | null {
  if (!review || !source || review.filePath !== source.filePath) return null;
  const { payload } = review;
  return payload.target_profile_name === target.trim() && payload.blueprint_json === JSON.stringify(source.blueprint)
    && JSON.stringify(payload.keep_existing_tables) === JSON.stringify(keepExisting) ? review.plan : null;
}

export function blueprintColumnLabel(table: BlueprintTableRef | null, column: string): string {
  return table ? `${table.global ? "global." : ""}${table.name}.${column}` : column;
}

export function blueprintImportSummary(actions: BlueprintImportAction[], blueprint: any, target: string) {
  const tables = new Map<string, string>((blueprint.tables ?? []).map((table: any) => [
    table.global ? `global/${table.name}` : `profile/${target}/${table.name}`,
    table.global ? `global.${table.name}` : table.name,
  ]));
  const created: string[] = [];
  const reused: string[] = [];
  const modules: string[] = [];
  const configuration: BlueprintImportAction[] = [];
  const conflicts: (BlueprintImportAction & { global: boolean; table: { name: string; global: boolean } | null })[] = [];
  let profile: "create" | "reuse" | null = null;
  for (const item of actions) {
    if (item.action === BlueprintAction.Conflict) {
      const table = (blueprint.tables ?? []).find((table: any) => item.resource === (table.global ? `global/${table.name}` : `profile/${target}/${table.name}`));
      conflicts.push({ ...item, table: table ? { name: table.name, global: !!table.global } : null, resource: tables.get(item.resource) ?? item.resource, global: (blueprint.tables ?? []).some((table: any) => table.global && item.resource === `global/${table.name}`) });
    } else if (item.resource === `profile/${target}` && (item.action === BlueprintAction.Create || item.action === BlueprintAction.Reuse)) {
      profile = item.action === BlueprintAction.Create ? "create" : "reuse";
    } else if (tables.has(item.resource) && (item.action === BlueprintAction.Create || item.action === BlueprintAction.Reuse)) {
      (item.action === BlueprintAction.Create ? created : reused).push(tables.get(item.resource)!);
    } else if (item.action === BlueprintAction.Enable && item.resource.startsWith(`profile/${target}/module/`)) {
      modules.push(item.resource.slice(`profile/${target}/module/`.length));
    } else {
      configuration.push(item);
    }
  }
  return { profile, created, reused, modules, configuration, conflicts };
}

export type BlueprintImportTableStatus = "new" | "matches" | "kept" | "conflict";

export function blueprintImportTableStatuses(actions: BlueprintImportAction[], blueprint: any, target: string, keepExisting: BlueprintTableRef[]): (BlueprintImportTableStatus | undefined)[] {
  return (blueprint.tables ?? []).map((table: any) => {
    const resource = table.global ? `global/${table.name}` : `profile/${target}/${table.name}`;
    const operations = actions.filter((item) => item.resource === resource);
    if (operations.some((item) => item.action === BlueprintAction.Conflict)) return "conflict";
    if (operations.some((item) => item.action === BlueprintAction.Create)) return "new";
    if (operations.some((item) => item.action === BlueprintAction.Reuse)) return keepExisting.some((kept) => kept.name === table.name && kept.global === !!table.global) ? "kept" : "matches";
    return undefined;
  });
}
