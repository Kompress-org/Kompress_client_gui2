import { useLayoutEffect, useRef } from "react";
import { currentGeneration } from "@/connection_management/context";
import { translate as tr } from "@/i18n";
import type { RecordStatus } from "@/records/lib/lifecycle";
import { invoke } from "@/shared/api/transport";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import type { Channel, Check } from "./api";
import { approveInvoiceCheck } from "./validation";

export function useInvoiceCheck(profile: string, channel: Channel | undefined, table: string | undefined, recordId: string) {
  const confirm = useConfirm();
  const target = useRef(0);
  const running = useRef<Promise<void> | null>(null);
  useLayoutEffect(() => () => { target.current++; }, [profile, channel, table, recordId]);

  async function review(previous: Check | null, perform: () => Promise<void>) {
    if (!channel) return;
    const id = Number(recordId.trim());
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(tr("einvoicing-record-invalid"));
    const request = target.current;
    const generation = currentGeneration();
    const current = () => request === target.current && generation === currentGeneration();
    const status = async () => table
      ? invoke<RecordStatus>("record_status", { profile, table, id: String(id) }).catch(() => undefined)
      : undefined;
    const approved = await approveInvoiceCheck(!channel.disabled, previous, status, () => confirm({
      title: tr("einvoicing-check-lock-title", { id: String(id) }),
      description: tr("einvoicing-check-lock-detail", { channel: channel.name, table: table ?? channel.mapping }),
      confirmLabel: tr("einvoicing-check"), tone: "warning",
    }), current);
    if (approved && current()) await perform();
  }

  return (previous: Check | null, perform: () => Promise<void>) =>
    running.current ??= review(previous, perform).finally(() => { running.current = null; });
}
