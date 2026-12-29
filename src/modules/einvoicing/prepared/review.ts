import type { Connection } from "../../connect_tables/api";
import type { PreparedInvoice } from "../api";
import { Way, type InvoiceTemplate } from "../printed/model.ts";
import { normalizeRecordId } from "../../../records/lib/openExactRecord.ts";

export type InvoiceSource = { profile: string; table: string; record: string };

export function invoiceReviewRoute(year = "", source?: InvoiceSource) {
  const params = new URLSearchParams({ review: "1" });
  if (source) {
    params.set("invoiceProfile", source.profile);
    params.set("invoiceTable", source.table);
    params.set("reviewInvoice", source.record);
  } else if (year) params.set("year", year);
  return `/einvoicing?${params}`;
}

// A follow connection identifies the source table and year, never a particular invoice.
export function followsToInvoices(connections: Connection[], profile: string, table: string, invoiceTable: string) {
  return connections.some(item => item.follow && item.profile === profile && !item.source.global
    && item.source.name === table && item.groups.some(group => group.targets.some(target =>
      target.table.global && target.table.name === invoiceTable)));
}

export function reviewSource(params: URLSearchParams) {
  const profile = params.get("invoiceProfile");
  const table = params.get("invoiceTable");
  const record = params.get("reviewInvoice");
  if (profile && table && record && normalizeRecordId(record) === record) return { profile, table, record };
}

export function invoiceTemplateRoute(source: InvoiceSource, template: InvoiceTemplate, way?: Way) {
  const params = new URLSearchParams({
    section: "templates", profile: template.profile_name, editTemplate: template.template_name,
    reviewTemplate: template.template_name, reviewInvoice: source.record, invoiceTable: source.table,
    invoiceProfile: source.profile,
  });
  if (way) params.set("reviewWay", String(way));
  return `/documents?${params}`;
}

export function reviewReturnRoute(params: URLSearchParams, profile: string, shared: string) {
  const source = reviewSource(params);
  const template = params.get("reviewTemplate");
  if (!template || !source || source.profile !== shared || params.get("profile") !== profile) return;
  const destination = new URLSearchParams({ review: "1", invoiceProfile: shared, invoiceTable: source.table,
    reviewInvoice: source.record, reviewTemplate: template, templateProfile: profile });
  const way = params.get("reviewWay");
  if (way === String(Way.Electronic) || way === String(Way.OnlyPdf)) destination.set("reviewWay", way);
  return `/einvoicing?${destination}`;
}

export function reviewTarget(params: URLSearchParams, profile: string, table?: string) {
  const source = reviewSource(params);
  if (!source || source.profile !== profile || source.table !== table) return;
  return source.record;
}

export function reviewTemplate(params: URLSearchParams, invoice: PreparedInvoice) {
  const matches = invoice.templates.filter(template => template.may_use
    && template.profile_name === params.get("templateProfile") && template.template_name === params.get("reviewTemplate"));
  return matches.length === 1 ? matches[0] : undefined;
}

export function matchingInvoices(invoices: PreparedInvoice[], year: string, query: string) {
  const term = query.trim().toLocaleLowerCase();
  return invoices.filter(item => (!year || item.source_profile === year) && (!term ||
    [item.number, item.customer, item.recipient_participant_id, item.source_profile].some(value =>
      value.toLocaleLowerCase().includes(term))));
}
