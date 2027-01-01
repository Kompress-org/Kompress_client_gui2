import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import type { TableDeletionPlan } from "../api";

/** What goes with the table once the person confirms. Only the server knows it, so nothing is guessed here. */
export function TableDeletionEffects({ profile, table, plan }: { profile: string; table: string; plan: TableDeletionPlan }) {
  const removed = (["script", "validationRule"] as const).flatMap((kind) => {
    const removals = plan.removals.filter((removal) => removal.kind === kind);
    return removals.length ? [tr(`td-delete-removals-${kind}`, {
      columns: removals.map((removal) => kind === "script" && removal.description
        ? `${removal.column} (${removal.description})` : removal.column).join(", "),
    })] : [];
  });
  if (plan.versionPolicyCount) removed.push(tr("td-delete-removals-versionPolicy", { count: plan.versionPolicyCount }));
  return <>
    {plan.deletesProfile && <FeedbackAlert tone="warning">{tr("td-delete-also-profile", { table, profile })}</FeedbackAlert>}
    {removed.length > 0 && <div className="space-y-2">
      <p>{tr("td-delete-removes", { table })}</p>
      <ul className="max-h-64 overflow-y-auto list-disc pl-5 text-sm space-y-1 break-words">
        {removed.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </div>}
  </>;
}
