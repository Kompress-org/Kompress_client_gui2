import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { canManage, STRUCT_PROFILE, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { ProfileSelector } from "@/workspace/ProfileSelector";
import { useWorkspace } from "@/workspace/store";
import type { ReceivedDocument } from "../../api";
import { kindLabels } from "./InvoiceHeader";
import type { Obstacle } from "./readiness";

/** One sentence about what is missing and one way to solve it. Who may not solve it is told whom to ask. */
export function NotReady({ obstacle, item, year, mayImport, busy, failed, importAgain, openYear, back }: {
  obstacle: Obstacle; item: ReceivedDocument | null; year: string; mayImport: boolean; busy: boolean;
  /** Why the last try to solve it did not help. */
  failed: string;
  importAgain: () => void; openYear: (year: string) => void; back: () => void;
}) {
  const navigate = useNavigate();
  const permissions = useAuth(state => state.permissions);
  const years = useWorkspace(state => state.profiles);
  const setup = canManage(permissions, STRUCT_TABLE);
  const modules = canManage(permissions, STRUCT_PROFILE);
  const button = (label: string, action: () => void) => <Button size="sm" disabled={busy} onClick={action}>{label}</Button>;
  function open(route: string, tab: string) {
    // The setup is always the one of the year chosen for the whole program.
    const workspace = useWorkspace.getState();
    if (workspace.selectedProfile !== year) {
      workspace.setSelectedProfile(year);
      workspace.setSelectedTable("", "");
    }
    navigate(route, { state: { tab } });
  }
  const openSetup = () => button(tr("received-import-open-setup"), () => open("/connect-tables", "setup"));
  const again = (label: string) => mayImport ? button(label, importAgain) : tr("received-import-ask-import");

  function solution(): { text: string; action: ReactNode } {
    switch (obstacle.kind) {
      case "missing": return { text: tr("received-import-missing"), action: button(tr("received-import-back"), back) };
      case "notFetched": return { text: tr("received-import-not-fetched"), action: again(tr("postman-fetch-again")) };
      case "unfinished": return { text: tr("received-import-unfinished"), action: again(tr("postman-finish")) };
      case "refused": return { text: tr("received-import-refused"), action: again(tr("inbox-import-again")) };
      case "noYear": return { text: tr("received-import-no-year"), action: <ProfileSelector /> };
      case "moduleOff": return { text: tr("received-import-module-off", { year }), action: modules
        ? button(tr("modules-open-settings"), () => open("/profile-settings", "modules")) : tr("received-import-ask-module") };
      // Without the right to all of its tables a person is not told that a connection exists.
      case "noConnection": return { text: tr("received-import-no-connection", { year }), action: setup ? openSetup() : tr("received-import-ask-setup") };
      case "notTaken": return { text: tr("received-import-not-taken", { year, kind: item ? tr(kindLabels[item.kind]) : "" }),
        action: setup ? openSetup() : tr("received-import-ask-setup") };
      case "taken": return { text: tr("received-import-taken", { year: obstacle.year }),
        action: years.includes(obstacle.year) && button(tr("connect-review-open-year", { year: obstacle.year }), () => openYear(obstacle.year)) };
    }
  }
  const { text, action } = solution();
  return <FeedbackAlert tone={obstacle.kind === "taken" ? "info" : "warning"} descriptionClassName="grid justify-items-start gap-2">
    <p className="font-medium">{text}</p>
    {failed ? <p>{tr("received-import-failed-again", { reason: failed })}</p>
      : item?.import_error && !item.record_id && <p>{translateError(item.import_error)}</p>}
    {action}
  </FeedbackAlert>;
}
