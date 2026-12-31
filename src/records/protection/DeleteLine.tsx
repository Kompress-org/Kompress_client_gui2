import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { requestConfirm } from "@/shared/utils/confirmService";
import { useWorkspace } from "@/workspace/store";
import { recordsApi } from "../api";
import { DeletionReview, deletionBlockers } from "../components/DeletionReview";
import type { RowRevision } from "../lib/rowRevision";
import type { ProtectedRecord } from "./model";
import type { useProtection } from "./useProtection";

export function DeleteLine({ record, revision, disabled, protection, current, busy, updated, failed }: {
  record: ProtectedRecord; revision: () => RowRevision; disabled: boolean; protection: ReturnType<typeof useProtection>;
  current: () => boolean; busy: (value: boolean) => void; updated: () => Promise<void>; failed: (message: string) => void;
}) {
  const [blockers, setBlockers] = useState<Awaited<ReturnType<typeof deletionBlockers>>>();
  const { profile, table, id } = record;
  async function remove() {
    if (disabled || !current() || protection.intercept({ kind: "delete" }, () => void remove(), record)) return;
    busy(true);
    try {
      const data = await deletionBlockers(profile, table, id);
      if (!current()) return;
      if (data.restricted || data.groups.length) { setBlockers(data); return; }
      if (!await requestConfirm({ title: tr("td-tab-delete"), description: table + " #" + id + " · " + tr("gui-this-cannot-be-undone"),
        destructive: true, confirmLabel: tr("td-tab-delete") }) || !current()) return;
      await recordsApi.deleteRecord(profile, table, id, revision());
      await updated();
    } catch (error) { failed(translateError(error)); }
    finally { busy(false); }
  }
  return <>
    <Button variant="ghost" size="sm" disabled={disabled} onClick={() => void remove()}>{tr("td-tab-delete")}</Button>
    {blockers && <DeletionReview {...record} initial={blockers} onClose={() => setBlockers(undefined)}
      onOpen={(child, row) => { useWorkspace.getState().openExactRecord(profile, child, row); }} />}
  </>;
}
