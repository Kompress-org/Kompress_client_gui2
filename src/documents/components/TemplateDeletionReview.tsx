import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import type { TemplateDeletionReview } from "../lib/templateDeletion";

export function TemplateDeletionDetails({ plan }: { plan: TemplateDeletionReview }) {
  const { deleting, retained, previewSnapshotIds, hasData } = plan;
  if (!deleting.length && !retained.length && !previewSnapshotIds.length) return null;
  return <div className="space-y-3 text-sm wrap-anywhere">
    {hasData && <FeedbackAlert tone="warning">{tr("template-workspace-delete-unsafe")}</FeedbackAlert>}
    {previewSnapshotIds.length > 0 && <p className="font-medium text-destructive-text">
      {tr("profile-templates-delete-previews", { count: previewSnapshotIds.length })}
    </p>}
    <div className="max-h-[40dvh] space-y-3 overflow-auto" tabIndex={-1}>
      {retained.length > 0 && <section className="space-y-2">
        <p className="font-medium">{tr("template-workspace-delete-retained")}</p>
        <table className="w-full table-fixed text-left">
          <thead className="bg-muted"><tr>
            <th className="p-2">{tr("template-workspace-attachment-profile")}</th>
            <th className="p-2">{tr("template-workspace-source-table")}</th>
            <th className="p-2">{tr("template-workspace-table-data")}</th>
          </tr></thead>
          <tbody>{retained.map(table => <tr key={table.attachment_id + "/" + table.collection_path} className="border-t">
            <td className="p-2">{table.attachment_profile_name}
              {table.collection_path && <div className="text-muted-foreground">{table.collection_path}</div>}
            </td>
            <td className="p-2">{table.profile_name} / {table.table_name}</td>
            <td className={table.has_rows ? "p-2 font-semibold text-warning-text" : "p-2"}>
              {tr(table.has_rows ? "template-workspace-has-data" : "template-workspace-empty-table")}
            </td>
          </tr>)}</tbody>
        </table>
      </section>}
      {deleting.length > 0 && <section className="space-y-2">
        <p className="font-medium text-destructive-text">{tr("template-workspace-delete-generated")}</p>
        <table className="w-full table-fixed text-left">
          <thead className="bg-muted"><tr>
            <th className="p-2">{tr("documents-profile")}</th>
            <th className="p-2">{tr("label-table-name")}</th>
          </tr></thead>
          <tbody>{deleting.map(table => <tr key={table.table_definition_id} className="border-t">
            <td className="p-2">{table.profile_name}</td>
            <td className="p-2">{table.table_name}</td>
          </tr>)}</tbody>
        </table>
      </section>}
    </div>
  </div>;
}
