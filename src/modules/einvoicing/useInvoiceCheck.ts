import { useMemo, useRef } from "react";
import { currentGeneration, isSwitching } from "@/connection_management/context";
import { translate as tr } from "@/i18n";
import type { RecordStatus } from "@/records/lib/lifecycle";
import { invoke } from "@/shared/api/transport";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { einvoicingApi, type Channel, type Check, type PreparedInvoice } from "./api";
import { invoiceCheckTitle, runInvoiceCheck, type CheckedInvoice } from "./validation";

export function useInvoiceCheck(profile: string, channel: Channel | undefined, table: string | undefined, invoice: PreparedInvoice | undefined) {
  const confirm = useConfirm();
  const generation = currentGeneration();
  const source = useMemo(() => ({ profile, channel, table, invoice, generation }), [profile, channel, table, invoice, generation]);
  const last = useRef<CheckedInvoice | undefined>(undefined);
  const review = useActionGuard(source);

  return (previous: Check | null, setCheck: (value: Check | null) => void) => review(async active => {
    const current = () => active() && !isSwitching() && generation === currentGeneration();
    if (!current() || !channel || channel.disabled || !invoice) return;
    try {
      const checked = await runInvoiceCheck({
        source, invoice, current, previous: previous && previous === last.current?.check ? last.current : undefined,
        status: async () => table
          ? invoke<RecordStatus>("record_status", { profile, table, id: invoice.record_id }).catch(() => undefined)
          : undefined,
        confirm: () => confirm({
          title: invoiceCheckTitle(invoice, tr),
          description: tr("einvoicing-check-lock-detail", { channel: channel.name, table: table ?? channel.mapping }),
          confirmLabel: tr("einvoicing-check"), tone: "warning",
        }),
        check: id => einvoicingApi.einvoicingCheck(profile, channel.name, id),
      });
      if (checked && current()) {
        last.current = checked;
        setCheck(checked.check);
      }
    } catch (cause) {
      if (!current()) return;
      last.current = undefined;
      setCheck(null);
      throw cause;
    }
  });
}
