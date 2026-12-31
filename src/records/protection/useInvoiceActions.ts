import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { toast } from "sonner";
import { DraftKind, einvoicingApi } from "@/modules/einvoicing/api";
import { useWorkspace } from "@/workspace/store";
import { useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile, workspaceTableName } from "@/workspace/workspaceCache";
import { tableProfile } from "@/tables/lib/tableTarget";
import { parseRecordCommandError } from "../lib/recordCommandError";
import { protectionApi } from "./api";
import { invoiceChoice, type InvoiceChoice } from "./invoice";
import { Outcome } from "./model";
import type { OpenRecord, Reviewed } from "./review";

export function useInvoiceActions(shown: Reviewed | undefined, open: OpenRecord, retry: () => void,
  setBusy: (value: boolean) => void, setError: (message: string) => void) {
  const [choice, setChoice] = useState<InvoiceChoice>();
  const session = useWorkspaceSession();
  const shared = workspaceSharedProfile(useWorkspaceResource(session?.profileTree));
  const copy = shown?.outcome === Outcome.CreateCopy;
  const operation = useRef<string | null>(null);
  const running = useRef(false);
  useEffect(() => {
    setChoice(undefined);
    if (!copy || !shown || shown.hiddenInvoice || !shared) return;
    let active = true;
    void invoiceChoice(shown.record, shared, () => active).then(result => {
      if (active) setChoice(result);
    }).catch(() => { /* An unavailable billing workspace does not prevent making a copy. */ });
    return () => { active = false; };
  }, [shown, shared, copy]);

  async function create(kind: "copy" | "credit") {
    if (!copy || !shown || shown.hiddenInvoice || running.current || !session?.isCurrent()) return;
    const { record, revision, review } = shown;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      if (kind === "credit") {
        if (!choice?.credit) return;
        operation.current ??= crypto.randomUUID();
        const draft = await einvoicingApi.createDraft(shared, choice.credit, DraftKind.CreditNote, operation.current);
        if (!session.isCurrent()) return;
        useWorkspace.getState().bumpRecordDataRevision();
        await open({ ...record, profile: shared, id: draft.record_id });
      } else if (review.confirmation) {
        const details = session.profileDetails(record.profile).get()?.tables?.find(table => table.name === record.table);
        const table = details ?? (await session.tableCatalog(record.profile).fetch()).find(item => workspaceTableName(item) === record.table);
        const owner = tableProfile(table, table?.global ? shared : record.profile);
        if (!session.isCurrent()) return;
        if (!table || !owner.profile || owner.conflict || owner.malformed) throw { i18n_key: "msg-cannot-open-the-selected-record" };
        const draft = await protectionApi.copy(record, revision, review.confirmation);
        if (!session.isCurrent()) return;
        useWorkspace.getState().bumpRecordDataRevision();
        for (const omitted of draft.omitted) toast.info(tr("protection-omitted", omitted));
        await open({ ...record, profile: owner.profile, id: draft.id });
      }
    } catch (error) {
      if (parseRecordCommandError(error)?.kind === "protection-stale") retry();
      else setError(translateError(error));
    } finally { running.current = false; setBusy(false); }
  }
  return { copy, choice, create };
}
