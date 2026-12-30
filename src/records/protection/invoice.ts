import { DraftKind, einvoicingApi } from "@/modules/einvoicing/api";
import { outgoingApi } from "@/modules/einvoicing/outgoing/api";
import { invoiceSetup } from "@/modules/einvoicing/postman/setup";
import type { InvoiceTarget } from "@/modules/einvoicing/printed/model";
import type { ProtectedRecord } from "./model";

export type InvoiceChoice = { number: string; credit?: InvoiceTarget };

export async function invoiceChoice(record: ProtectedRecord, profile: string, active: () => boolean): Promise<InvoiceChoice | undefined> {
  const [channels, mappings] = await Promise.all([einvoicingApi.einvoicingChannels(profile, true), einvoicingApi.xmlMappings(profile)]);
  const names = new Set(mappings.filter(mapping => mapping.table_name === record.table).map(mapping => mapping.name));
  const routes = new Set(channels.filter(channel => names.has(channel.mapping)).map(channel => channel.name));
  if (!routes.size || !active()) return;

  let before = "0";
  do {
    const page = await einvoicingApi.einvoicingDeliveries(profile, "", before, record.id).catch(() => undefined);
    if (!page) break;
    const delivery = page.deliveries.find(item => item.record_id === record.id && routes.has(item.channel)
      && item.draft_kinds.includes(DraftKind.CreditNote));
    if (delivery) return { number: delivery.number, credit: { Delivery: delivery.id } };
    before = page.next_before_id;
  } while (active() && before !== "0");

  const setup = invoiceSetup(channels);
  if (!active() || !setup || !names.has(setup.mapping)) return;
  // Printed invoices are ordered by record id. Manual issues use their own sequence.
  const cursor = record.id === "9223372036854775807" ? "0" : String(BigInt(record.id) + 1n);
  const printed = await einvoicingApi.printedInvoices(profile, cursor).catch(() => undefined);
  const closed = printed?.invoices.find(row => row.invoice?.record_id === record.id);
  if (closed) return { number: closed.invoice?.number ?? "",
    credit: closed.draft_kinds.includes(DraftKind.CreditNote) ? { Record: record.id } : undefined };
  before = "0";
  while (active()) {
    const page = await outgoingApi.issued(profile, before);
    const issue = page.invoices.find(row => row.invoice?.record_id === record.id);
    if (issue) return { number: issue.invoice?.number ?? "",
      credit: issue.draft_kinds.includes(DraftKind.CreditNote) ? { Record: record.id } : undefined };
    if (page.next_before_id === "0") return;
    before = page.next_before_id;
  }
}
