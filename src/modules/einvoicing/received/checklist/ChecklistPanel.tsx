import { isAdminRole } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { ItemRow } from "./ItemRow";
import type { Checklist } from "./model";
import { sharedReasons } from "./state";
import type { ChecklistOf } from "./useChecklist";
import { useItemActions } from "./useItemActions";

/** What is on the document and where the person has it. Only buttons, so nothing can be changed by a slip. */
export function ChecklistPanel({ list, checklist, year, mayWork }: { list: ChecklistOf; checklist: Checklist; year: string; mayWork: boolean }) {
  const actions = useItemActions(list, year, mayWork);
  const { all, ofLines, items } = sharedReasons(checklist.items);
  const linksNothing = actions.linksNothing(items);
  const admin = isAdminRole(useAuth(state => state.role));
  return <>
    <fieldset disabled={list.busy} className="@container min-w-0 rounded-lg border bg-card text-sm text-card-foreground">
      {(linksNothing || all.length + ofLines.length > 0) && <div className="grid gap-1 rounded-t-lg border-b bg-muted px-4 py-2.5 text-xs">
        {linksNothing && <p>{tr("checklist-link-right", { account: admin ? "admin" : "other" })}</p>}
        {all.map(reason => <p key={reason}>{translateSystemMessage(reason)}</p>)}
        {ofLines.map(reason => <p key={reason}>{tr("checklist-all-lines", { reason: translateSystemMessage(reason) })}</p>)}
      </div>}
      <ul aria-label={tr("checklist-title")} className="divide-y">
        {items.map(item => {
          const problem = actions.problemOf(item);
          return <ItemRow key={`${item.kind}/${item.row}`} item={item} kind={checklist.document.kind} year={year} actions={actions.of(checklist, item)}
            problem={problem && <ErrorAlert>{problem}</ErrorAlert>} />;
        })}
      </ul>
    </fieldset>
    {actions.picker}
  </>;
}
