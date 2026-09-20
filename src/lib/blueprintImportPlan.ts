export type BlueprintImportAction = { action: string; resource: string; detail: string };

export function blueprintImportSummary(actions: BlueprintImportAction[], blueprint: any, target: string) {
  const tables = new Map<string, string>((blueprint.tables ?? []).map((table: any) => [
    table.global ? `global/${table.name}` : `profile/${target}/${table.name}`,
    table.global ? `global.${table.name}` : table.name,
  ]));
  const created: string[] = [];
  const reused: string[] = [];
  const modules: string[] = [];
  const configuration: BlueprintImportAction[] = [];
  const conflicts: BlueprintImportAction[] = [];
  let profile: "create" | "reuse" | null = null;
  for (const item of actions) {
    if (item.action === "conflict") {
      conflicts.push({ ...item, resource: tables.get(item.resource) ?? item.resource });
    } else if (item.resource === `profile/${target}` && (item.action === "create" || item.action === "reuse")) {
      profile = item.action;
    } else if (tables.has(item.resource) && (item.action === "create" || item.action === "reuse")) {
      (item.action === "create" ? created : reused).push(tables.get(item.resource)!);
    } else if (item.action === "enable" && item.resource.startsWith(`profile/${target}/module/`)) {
      modules.push(item.resource.slice(`profile/${target}/module/`.length));
    } else {
      configuration.push(item);
    }
  }
  return { profile, created, reused, modules, configuration, conflicts };
}
