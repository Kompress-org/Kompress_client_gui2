import { recordsApi } from "@/records/api";
import { requireRowRevision } from "@/records/lib/rowRevision";
import { tablesApi } from "@/tables/api";
import type { Money } from "@/shared/utils/money";
import { invoke } from "@/shared/api/transport";
import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
import { adjustmentMoney, InvoiceProblem, parseMapping, populate, type Column, type Columns, type Mapping, type Source, type Invoice, type Row, calculate } from "./draft";
import { mappingTable } from "./setup";

export type SavedMapping = { id: string; revision: ReturnType<typeof requireRowRevision>; value: Mapping };

export async function savedMappings(profile: string) {
  const count = await recordsApi.getRecordCount(profile, mappingTable);
  const mappings = new Map<string, SavedMapping>();
  const invalid = new Set<string>();
  for (let i = 1; i <= count; i++) {
    const { data } = await recordsApi.getRecordAtPosition(profile, mappingTable, i);
    try {
      const value = parseMapping(data.Mapping);
      if (value.source !== data.Source || mappings.has(data.Source) || invalid.has(data.Source)) {
        throw new InvoiceProblem("erp-invalid", data.Source);
      }
      mappings.set(data.Source, { id: data.id, revision: requireRowRevision(data.row_revision), value });
    } catch {
      mappings.delete(data.Source);
      invalid.add(data.Source);
    }
  }
  return { mappings, invalid };
}

export async function saveMapping(profile: string, value: Mapping, saved?: SavedMapping) {
  const data = { Source: value.source, Mapping: JSON.stringify(value) };
  data.Mapping = JSON.stringify(parseMapping(data.Mapping));
  if (saved) await recordsApi.updateRecord(profile, mappingTable, saved.id, data, saved.revision);
  else await recordsApi.createRecord(profile, mappingTable, data);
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

export async function loadInvoice(profile: string, mapping: Mapping, id: string, root: Columns, detail: Columns) {
  const generation = currentGeneration();
  const { source, owner, detail: table } = mapping;
  if (!detail.direct.some(c => c.name === owner && c.link_target === source)) throw new InvoiceProblem("erp-invalid", owner);
  const order: Source = await recordsApi.getRecord(profile, source, id);
  const rows: Source[] = [];
  const filter = [{ kind: "column" as const, column: owner, value: id, exact: true }];
  const [result] = await recordsApi.countChildRecords(profile, [[table, owner, id]]);
  if (result.error) throw new Error(result.error);
  const count = Number(result.count);
  if (!Number.isSafeInteger(count) || count < 1) throw new InvoiceProblem("erp-no-lines", table);
  for (let i = 0; i < count; i++) {
    const response = await recordsApi.getFilteredRecord(profile, table, "", filter, i);
    if (Number(response.navigation.total) !== count || !isCurrentGeneration(generation)) throw new InvoiceProblem("erp-stale", table);
    rows.push(response);
  }
  rows.sort((a, b) => Number(BigInt(a.data.id) - BigInt(b.data.id)));
  return populate(mapping, order, rows, root, detail);
}

export type Prepared = Omit<Invoice, "lineAdjustments" | "exemptionReason"> & { vat: Row[]; line_adjustments: Row[][] };

export async function prepareDraft(input: Invoice): Promise<Prepared> {
  const { header, seller, buyer, lines, adjustments, payments, references, vat, totals, euroVat } = calculate(input);
  const currency = header["Currency code"];
  // Keep the confirmed date available to the editor on subsequent calculations.
  if (header["Tax point date"] === header["Issue date"]) header["Tax point date"] = "";
  const values = [...Object.values(totals), ...lines.map(l => l.cents), ...vat.flatMap(v => [v.base, v.cents])];
  const changes = new Map([...adjustments, ...lines.flatMap(line => line.changes)].map(row => [row, adjustmentMoney(row)] as const));
  for (const { amount, base } of changes.values()) {
    values.push(amount);
    if (base !== undefined) values.push(base);
  }
  if (euroVat !== undefined) {
    const euros = await invoke<Record<string, Money>>("einvoicing_draft_amounts", {
      currency: "EUR", hundredths: [String(euroVat)],
    });
    const money = euros[String(euroVat)];
    if (money?.currency !== "EUR") throw new InvoiceProblem("erp-currency", "BT-111");
    header["VAT total in EUR"] = money.amount;
  }
  const amounts = await invoke<Record<string, Money>>("einvoicing_draft_amounts", {
    currency, hundredths: [...new Set(values.map(String))],
  });
  const text = (value: bigint) => {
    const money = amounts[String(value)];
    if (money?.currency !== currency) throw new InvoiceProblem("erp-currency", "Currency code");
    return money.amount;
  };
  function adjusted(row: Row): Row {
    const { amount, base } = changes.get(row)!;
    return { ...row, Amount: text(amount), ...(base === undefined ? {} : { "Base amount": text(base) }) };
  }
  return {
    seller, buyer, adjustments: adjustments.map(adjusted), payments, references,
    header: { ...header, ...Object.fromEntries(Object.entries(totals).map(([field, value]) => [field, text(value)])) },
    lines: lines.map(({ row, cents }) => ({ ...row, "Line amount": text(cents) })),
    line_adjustments: lines.map(({ changes }) => changes.map(row => ({ ...adjusted(row), "Currency code": currency }))),
    vat: vat.map(v => ({
      "VAT category": v.category, "VAT rate": v.rate, "Taxable amount": text(v.base), "Tax amount": text(v.cents),
      "Exemption reason": v.reason ?? "", "Exemption reason code": v.code ?? "",
    })),
  };
}

export function commitDraft(profile: string, draft: Prepared) {
  return invoke<string | null>("einvoicing_create_draft", { profile, draft });
}
