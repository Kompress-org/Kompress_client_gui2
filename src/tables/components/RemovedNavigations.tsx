import { translate as tr } from "@/i18n";
import type { TableDeletionNavigation } from "../lib/tableDeletion";

type Source = { profile_name: string; table_name: string; removed_navigations: TableDeletionNavigation[] };

export function RemovedNavigations({ sources }: { sources: Source[] }) {
  if (!sources.some(source => source.removed_navigations.length)) return null;
  return <section className="space-y-2 text-sm wrap-anywhere">
    <p className="font-medium">{tr("td-delete-back-links")}</p>
    <ul className="max-h-64 list-disc space-y-1 overflow-y-auto pl-5">
      {sources.flatMap(source => source.removed_navigations.map(item =>
        <li key={item.table_definition_id + "/" + item.column_id}>{tr("td-delete-back-link", {
          profile: item.profile_name, table: item.table_name, column: item.column_name,
          sourceProfile: source.profile_name, sourceTable: source.table_name, link: item.link_column_name,
        })}</li>))}
    </ul>
  </section>;
}
