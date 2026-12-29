import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { tableCapabilities } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateRefusal } from "@/i18n";
import { openRecord } from "@/modules/connect_tables/review/RecordButton";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { linkExisting } from "@/records/linkExisting/linkExisting";
import { openNewRecord } from "@/records/recordOrigin/origin";
import { requestConfirm } from "@/shared/utils/confirmService";
import { confirmLeaveUnsavedChanges } from "@/shared/utils/unsaved";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { kindLabels } from "../state";
import { invoiceWay } from "../way";
import { checklistApi } from "./api";
import type { ItemActions } from "./ItemRow";
import type { Checklist, Item, Link, LinkTarget } from "./model";
import { itemWords, mayLinkNothing, placeOf, recordName } from "./state";
import type { ChecklistOf } from "./useChecklist";

type Right = "canUpdate" | "canInsert";
const keyOf = ({ kind, row }: Pick<Item, "kind" | "row">) => `${kind}/${row}`;

/** Everything that can be done with one item. Records are only opened, linked or begun here, never edited. */
export function useItemActions({ change, current }: ChecklistOf, year: string, mayWork: boolean) {
  const navigate = useNavigate();
  const session = useWorkspaceSession();
  const permissions = useAuth(state => state.permissions);
  const may = (right: Right) => ({ profile, table }: LinkTarget) => tableCapabilities(permissions, profile, table)[right];
  const guard = useDraftAction([year]);
  const [picking, setPicking] = useState<{ item: Item; target: LinkTarget }>();
  const [problem, setProblem] = useState<{ key: string; text: string }>();

  /** The reason of a failure stands at the item it belongs to. When only the answer got lost, the item says itself that it is `done`. */
  async function run(item: Item, work: () => Promise<unknown>, done: (now: Item) => boolean) {
    setProblem(undefined);
    try { await work(); } catch (cause) {
      const now = current()?.items.find(other => keyOf(other) === keyOf(item));
      if (!now || !done(now)) setProblem({ key: keyOf(item), text: translateRefusal(cause) });
    }
  }
  const leave = (action: () => void | Promise<void>) => void guard(() => confirmLeaveUnsavedChanges(), action);

  function open(link: Pick<Link, "profile" | "table" | "record">, version?: string) {
    const checklist = current();
    if (!checklist) return;
    leave(async () => {
      // The record page always works in the year chosen for the whole program.
      if (link.profile !== "global" && link.profile !== year) {
        if (!await requestConfirm({ title: tr("checklist-other-year", { year: link.profile }), description: tr("checklist-other-year-help", { year: link.profile }),
          confirmLabel: tr("checklist-switch-year", { year: link.profile }) })) return;
        useWorkspace.getState().setSelectedProfile(link.profile);
      }
      await openRecord(link.profile, { id: 0, name: link.table, global: false }, link.record, navigate, invoiceWay(checklist.document), version);
    });
  }

  const link = ({ item, target }: { item: Item; target: LinkTarget }, record: string) => run(item, () => change(
    () => linkExisting(session, { ...target, record, value: item.row }, linked => requestConfirm({
      title: tr("checklist-replace"), description: linked ? tr("checklist-replace-help", { linked }) : tr("checklist-replace-unnamed"), confirmLabel: tr("checklist-replace-confirm"), tone: "warning",
    })), () => undefined), now => now.links.some(link => link.profile === target.profile && link.table === target.table && link.record === record));

  function create({ document }: Checklist, item: Item, { profile, table, column, values }: LinkTarget) {
    leave(async () => {
      const { title } = itemWords(item, document.kind);
      const way = invoiceWay(document);
      const invoice = `${tr(kindLabels[document.kind])} ${way[1].label}`;
      const origin = { path: way[1].to, way, title: item.title === document.document_id ? invoice : `${invoice} · ${title}`, column, value: item.row };
      if (!openNewRecord({ profile, table, values: { ...values, [column]: item.row }, origin })) {
        // Nothing typed there may be lost, and a table keeps only one new entry.
        if (!await requestConfirm({ title: tr("checklist-unfinished", { table }), description: tr("checklist-unfinished-help"), confirmLabel: tr("checklist-unfinished-open") })) return;
        useWorkspace.getState().openRecordBuffer(profile, table, true);
      }
      navigate("/record?view=form");
    });
  }

  return {
    problemOf: (item: Item) => problem?.key === keyOf(item) ? problem.text : "",
    linksNothing: (items: Item[]) => mayLinkNothing(items, may("canUpdate")),
    of(checklist: Checklist, item: Item): ItemActions {
      const allowed = (right: Right) => item.targets.filter(may(right));
      const { may_be } = item;
      const same = may_be && allowed("canUpdate").find(({ profile, table, column }) => profile === may_be.profile && table === may_be.table && column === may_be.column);
      return {
        open,
        linkSame: same ? { name: recordName(may_be) || placeOf(may_be, year), choose: () => void link({ item, target: same }, may_be.record) } : undefined,
        link: { targets: allowed("canUpdate"), choose: target => setPicking({ item, target }) },
        create: { targets: allowed("canInsert"), choose: target => create(checklist, item, target) },
        setNeeded: mayWork ? needed => void run(item, () => change(target => checklistApi.setNeeded(target, item, needed), checklist => checklist), now => !now.not_needed === needed) : undefined,
      };
    },
    picker: picking && <RecordPickDialog open onOpenChange={open => { if (!open) setPicking(undefined); }} profile={picking.target.profile}
      fieldName={placeOf(picking.target, year)} targetTable={picking.target.table} onChoose={record => void link(picking, record)}
      onVisit={(record, version) => open({ ...picking.target, record }, version)} />,
  };
}
