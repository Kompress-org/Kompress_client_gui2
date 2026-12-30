import { ReadMode, type Asset, type AssetRef, type AssetSummary, type DatasetDefinition } from "../../reporting/lib/contracts.ts";
import type { WorkspaceTable } from "../../workspace/workspaceCache.ts";
import type { TableDeletionPlan } from "../api.ts";

type EnabledTemplate = {
  template_name: string;
  input_table_name: string;
  field_bindings?: Array<{ table_name?: string; source_table_name?: string; source_profile_name?: string }>;
};

type RenameSources = {
  getTableDeletionPlan: (profile: string, table: string) => Promise<Pick<TableDeletionPlan, "removals" | "blockers">>;
  listEnabledDocumentTemplates: (profile: string) => Promise<{ templates: EnabledTemplate[] }>;
  listReportAssets: (profile: string, archived: boolean) => Promise<{ assets: AssetSummary[]; can_manage: boolean }>;
  getReportAsset: (ref: AssetRef, mode: ReadMode) => Promise<Asset>;
  catalog: () => Promise<WorkspaceTable[]>;
  profiles: () => Promise<string[]>;
};

// Match relation names, not column aliases, comments or SQL string literals.
function sqlUsesTable(sql: string, target: string): boolean {
  const tokens = sql.match(/--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|[\p{L}\p{M}\p{N}_-]+|[.,()]/gu) ?? [];
  const from = new Set<number>();
  let depth = 0;
  let relation = false;
  for (const [index, token] of tokens.entries()) {
    if (token.startsWith("--") || token.startsWith("/*")) continue;
    const word = token.toLowerCase();
    if (word === "(") { depth++; relation = false; }
    else if (word === ")") { from.delete(depth--); relation = false; }
    else if (word === "from" || word === "join") { from.add(depth); relation = true; }
    else if (/^(where|group|order|having|union|limit|on|using)$/.test(word)) { from.delete(depth); relation = false; }
    else if (word === ",") relation = from.has(depth);
    else if (relation) {
      const name = word.replace(/^"|"$/g, "").replaceAll('""', '"');
      if (tokens[index + 1] !== "." && (name === target || name.endsWith("." + target))) return true;
      relation = false;
    } else if (word === "." && from.has(depth)) relation = true;
  }
  return false;
}

export function reportUsesTable(asset: Pick<Asset, "definition" | "datasets">, table: string): boolean {
  const target = table.toLowerCase();
  const matches = (dataset: DatasetDefinition) => dataset.view_date?.table_name.toLowerCase() === target
    || sqlUsesTable(dataset.sql, target);
  const { content } = asset.definition;
  if ("Dataset" in content) return matches(content.Dataset);
  return content.Dashboard.queries.some((query) => matches(query.definition))
    || asset.datasets.some((snapshot) => matches(snapshot.definition))
    || content.Dashboard.panels.some((panel) => panel.actions.some(({ target: action }) =>
      "Record" in action && action.Record.table_name.toLowerCase() === target));
}

export async function renameDependencies(profile: string, table: string, sources: RenameSources, current: () => boolean) {
  const scripts = new Set<string>();
  const templates = new Set<string>();
  const reports = new Set<string>();
  let incomplete = false;
  let hasRows = false;
  const target = table.toLowerCase();
  const matches = (name?: string) => name?.toLowerCase() === target;
  async function inspect(read: () => Promise<void>) {
    try { await read(); } catch { incomplete = true; }
  }

  await Promise.all([
    inspect(async () => {
      const plan = await sources.getTableDeletionPlan(profile, table);
      for (const removal of plan.removals) {
        if (removal.kind === "script") scripts.add([profile, table, removal.column].join("."));
      }
      for (const blocker of plan.blockers) {
        if (blocker.kind === "hasRows") hasRows = true;
        if (blocker.kind === "scriptReads") scripts.add([blocker.profileName, blocker.table, blocker.column].filter(Boolean).join("."));
      }
    }),
    inspect(async () => {
      const entry = (await sources.catalog()).find((item) => matches(item.name ?? item.table_name ?? item.tableName)
        && !!item.global === (profile === "global"));
      if (!entry) incomplete = true;
      if (entry?.group && "TemplateRootTable" in entry.group) templates.add(entry.group.TemplateRootTable);
    }),
    inspect(async () => {
      const profiles = profile === "global" ? (await sources.profiles()).filter((name) => name !== "global") : [profile];
      if (!profiles.length) incomplete = true;
      for (const name of profiles) {
        if (!current()) return;
        await Promise.all([
          inspect(async () => {
            const { templates: enabled } = await sources.listEnabledDocumentTemplates(name);
            for (const template of enabled) {
              if (matches(template.input_table_name) || template.field_bindings?.some((binding) =>
                matches(binding.table_name) || ((!binding.source_profile_name || binding.source_profile_name === profile)
                  && matches(binding.source_table_name)))) templates.add(template.template_name);
            }
          }),
          inspect(async () => {
            const { assets, can_manage } = await sources.listReportAssets(name, true);
            if (!can_manage) incomplete = true;
            const reads = assets.flatMap((asset) => {
              const modes: ReadMode[] = [];
              if (asset.can_edit) modes.push(ReadMode.Draft);
              else incomplete = true;
              if (asset.published_version > 0) modes.push(ReadMode.Published);
              return modes.map((mode) => ({ asset, mode }));
            });
            // Bound concurrent reads even on large report catalogues. No report is executed.
            for (let i = 0; i < reads.length && current(); i += 4) {
              await Promise.all(reads.slice(i, i + 4).map(({ asset, mode }) => inspect(async () => {
                const report = await sources.getReportAsset({ profile_name: name, asset_id: asset.id }, mode);
                if (reportUsesTable(report, table)) reports.add(asset.title || asset.id);
              })));
            }
          }),
        ]);
      }
    }),
  ]);

  return { scripts: [...scripts], templates: [...templates], reports: [...reports], incomplete, hasRows };
}

type Selection = { selectedProfile: string; selectedTable: string; selectedProfileForTable: string };

export function sameDesignSelection(before: Selection, current: Selection) {
  return before.selectedProfile === current.selectedProfile && before.selectedTable === current.selectedTable
    && (before.selectedProfileForTable || before.selectedProfile) === (current.selectedProfileForTable || current.selectedProfile);
}

export async function approveTableRename(
  profile: string, table: string, sources: RenameSources, current: () => boolean, discardsEdits: boolean,
  populated: () => void, confirm: (references: Awaited<ReturnType<typeof renameDependencies>>) => Promise<boolean>,
) {
  if (!current()) return false;
  const references = await renameDependencies(profile, table, sources, current);
  if (!current()) return false;
  if (references.hasRows) {
    populated();
    return false;
  }
  const { scripts, templates, reports, incomplete } = references;
  if (!scripts.length && !templates.length && !reports.length && !incomplete && !discardsEdits) return true;
  return await confirm(references) && current();
}
