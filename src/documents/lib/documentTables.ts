import { isTableKindVisible, tableKindOf, type TableFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import { workspaceTableName, type ProfileTree } from "@/workspace/workspaceCache";
import type { DocumentSnapshot } from "@/documents/lib/documentSnapshot";

/** The tables to narrow the documents of a profile by: its own, and those its documents were made from. */
export function documentTables({ tree, profile, shared, documents, inUse, hidden }: {
  tree: ProfileTree | undefined;
  profile: string;
  shared: string;
  documents: readonly Pick<DocumentSnapshot, "source_records">[];
  /** Stay listed whatever is hidden. */
  inUse: readonly string[];
  hidden: readonly TableFilter[];
}): string[] {
  const tables = (tree?.profiles ?? []).filter((item) => item.name === profile || item.name === shared).flatMap((item) => item.tables ?? []);
  const visible = ({ table_name: name, profile_name }: DocumentSnapshot["source_records"][number]) => {
    const known = tables.filter((table) => workspaceTableName(table) === name);
    if (known.length === 0) return isTableKindVisible(undefined, profile_name === shared, hidden);
    return known.some((table) => isTableKindVisible(tableKindOf(table), !!table.global, hidden));
  };
  const own = (tree?.profiles?.find((item) => item.name === profile)?.tables ?? [])
    .filter((table) => (!table.global || profile === shared) && isTableKindVisible(tableKindOf(table), !!table.global, hidden))
    .map(workspaceTableName).filter((name) => name !== "doc_runs");
  const sources = documents.flatMap((doc) => doc.source_records)
    .filter((source) => source.profile_name === profile || source.profile_name === shared)
    .filter(visible).map((source) => source.table_name);
  return [...new Set([...inUse, ...own, ...sources].filter(Boolean))].sort();
}
