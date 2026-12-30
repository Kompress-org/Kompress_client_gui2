import type { BlueprintSource } from "../../../tables/lib/blueprintDraft.ts";

export function connectionSetupTarget(source: BlueprintSource | null): string | undefined {
  if (!source?.target || source.target === "global") return;
  const { modules, profile } = source.blueprint;
  if (Array.isArray(modules) && modules.includes("connect_tables") && !profile?.table_connections?.length) {
    return source.target;
  }
}

export const ConnectionImportAction = { Unspecified: 0, Create: 1, Unchanged: 2, Replace: 3, Invalid: 4 } as const;
export type ConnectionImportAction = typeof ConnectionImportAction[keyof typeof ConnectionImportAction];
export type ConnectionsImportRequest = { profile: string; json: string };
export type ConnectionsImportPlan = {
  digest: string;
  items: { name: string; action: ConnectionImportAction; detail: string; duplicate_of: string }[];
};
export type ApplyConnectionsImportRequest = {
  source: ConnectionsImportRequest;
  digest: string;
  create: string[];
  replace: string[];
};

export type ConnectionFile =
  | { kind: "export"; names: string[] }
  | { kind: "import"; path: string; source: ConnectionsImportRequest; plan: ConnectionsImportPlan };

export function bulkChoices(file: ConnectionFile): string[] {
  if (file.kind === "export") return file.names;
  return file.plan.items.filter(item => item.action === ConnectionImportAction.Create && !item.duplicate_of).map(item => item.name);
}

export function initialChoices(file: ConnectionFile): Set<string> {
  if (file.kind === "import" && file.plan.items.some(item => item.action === ConnectionImportAction.Invalid)) {
    return new Set();
  }
  return new Set(bulkChoices(file));
}

export function importRequest(file: Extract<ConnectionFile, { kind: "import" }>, profile: string,
  selected: ReadonlySet<string>): ApplyConnectionsImportRequest | undefined {
  const { source, plan } = file;
  if (profile !== source.profile || !plan.digest) return;
  const create: string[] = [];
  const replace: string[] = [];
  for (const { name, action } of plan.items) {
    if (!selected.has(name)) continue;
    if (action === ConnectionImportAction.Create) create.push(name);
    else if (action === ConnectionImportAction.Replace) replace.push(name);
    else return;
  }
  if (!selected.size || selected.size !== create.length + replace.length) return;
  return { source, digest: plan.digest, create, replace };
}
