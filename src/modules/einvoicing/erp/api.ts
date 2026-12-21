import { invoke } from "@/shared/api/transport";
import { tablesApi } from "@/tables/api";
import type { Column, Columns, Invoice, Mapping } from "./draft";
import { draftFromWire, draftToWire, InvoiceProblem, mappingFromWire, mappingToWire, type Calculated, type DraftWire,
  type FieldPlace, type ProblemWire, type SourceWire } from "./wire";

export type Prepared = { invoice: Invoice; missing: FieldPlace[]; invoiceIds: string[] };
/** `existing` is the invoice that kept a second one from being created. */
export type Created = { created: string } | { existing: string };

export const invoiceSourcesApi = {
  list: (profile_name: string) =>
    invoke<{ sources: SourceWire[] }>("einvoicing_list_invoice_sources", { payload: { profile_name } })
      .then(({ sources }) => new Map(sources.map(source => [source.table_name, mappingFromWire(source)]))),
  put: (profile: string, mapping: Mapping) =>
    invoke<SourceWire>("einvoicing_put_invoice_source", { payload: { source: mappingToWire(profile, mapping) } }),
  delete: (profile_name: string, table_name: string) =>
    invoke<void>("einvoicing_delete_invoice_source", { payload: { profile_name, table_name } }),
};

export async function prepareInvoice(profile_name: string, table_name: string, record_id: string): Promise<Prepared> {
  const outcome = await invoke<{ prepared: { draft: DraftWire; missing: FieldPlace[]; invoice_ids: string[] } } | { problem: ProblemWire }>(
    "einvoicing_prepare_invoice", { record: { profile_name, table_name, record_id } });
  if ("problem" in outcome) throw new InvoiceProblem(outcome.problem);
  const { draft, missing, invoice_ids } = outcome.prepared;
  return { invoice: draftFromWire(draft), missing, invoiceIds: invoice_ids };
}

export async function calculateInvoice(invoice: Invoice): Promise<Calculated> {
  const { result } = await invoke<{ result: { Invoice: Calculated } | { Problem: ProblemWire } }>(
    "einvoicing_calculate_invoice", { payload: { draft: draftToWire(invoice) } });
  if ("Problem" in result) throw new InvoiceProblem(result.Problem);
  return result.Invoice;
}

export async function createInvoice(profile_name: string, table_name: string, record_id: string, invoice: Invoice, repeat: boolean) {
  const outcome = await invoke<Created | { problem: ProblemWire }>("einvoicing_create_invoice", {
    record: { profile_name, table_name, record_id }, draft: draftToWire(invoice), repeat,
  });
  if ("problem" in outcome) throw new InvoiceProblem(outcome.problem);
  return outcome;
}

export async function sourceColumns(profile: string, table: string): Promise<Columns> {
  const direct: Column[] = (await tablesApi.getTableStructure(profile, table)).columns;
  const targets = new Map<string, Promise<Column[]>>();
  const linked = await Promise.all(direct.filter(c => c.link_target).map(async column => {
    const target = column.link_target!;
    if (!targets.has(target)) targets.set(target, tablesApi.getTableStructure(profile, target)
      .then(result => result.columns as Column[]).catch(() => []));
    return [column.name, await targets.get(target)!] as const;
  }));
  return { direct, linked: Object.fromEntries(linked) };
}
