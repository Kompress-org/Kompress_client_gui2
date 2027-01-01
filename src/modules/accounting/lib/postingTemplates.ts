import type { Money } from "@/shared/utils/money";
import type { Int64 } from "@/shared/utils/int64";

export const POSTING_TEMPLATES_TABLE = "post_templates";

export type PostingTemplateInputKind = "money" | "decimal" | "text" | "date" | "account" | "record";
export type PostingSide = "debit" | "credit";

export type PostingTemplateSummary = { id: string; name: string };

export type PostingTemplateInput = {
  key: string;
  label: string;
  kind: PostingTemplateInputKind;
  required: boolean;
  targetColumnName: string | null;
};

export type PostingTemplateDescription = {
  id: string;
  revision: Int64;
  name: string;
  tableName: string;
  currency: string;
  inputs: PostingTemplateInput[];
};

export type GeneratedPostingRow = {
  lineId: string;
  account: string;
  side: PostingSide;
  amount: Money | null;
  values: Record<string, string>;
};

export type PostingTemplateRows = {
  currency: string;
  rows: GeneratedPostingRow[];
  totalDebit: Money | null;
  totalCredit: Money | null;
};

export type PostingTemplateRequest = { document: string; date: string; inputs: Record<string, string> };

/** The values a preview was made of, as the server read them, and the token of its rows. Posted back unchanged. */
export type ReviewedPosting = PostingTemplateRequest & { templateId: Int64; reviewToken: string };

export type PostingTemplatePreview = PostingTemplateRows & { reviewed: ReviewedPosting };

export type PostingTemplateApplied = { posting: PostingTemplateRows; insertedIds: string[] };

const INPUT_KINDS: Record<number, PostingTemplateInputKind> = { 1: "money", 2: "decimal", 3: "text", 4: "date", 5: "account", 6: "record" };
const SIDES: Record<number, PostingSide> = { 1: "debit", 2: "credit" };

const text = (input: unknown) => input == null ? "" : String(input);
const record = (input: unknown): Record<string, unknown> => input && typeof input === "object" ? input as Record<string, unknown> : {};

function money(input: unknown): Money | null {
  if (input == null) return null;
  const value = record(input);
  if (typeof value.amount !== "string" || typeof value.currency !== "string" || !value.currency) throw new Error("Invalid posting template money");
  return { amount: value.amount, currency: value.currency };
}

function inputKind(input: unknown): PostingTemplateInputKind {
  const kind = INPUT_KINDS[Number(input)];
  if (!kind) throw new Error(`Unknown posting template input kind: ${text(input)}`);
  return kind;
}

function side(input: unknown): PostingSide {
  const value = SIDES[Number(input)];
  if (!value) throw new Error(`Unknown posting side: ${text(input)}`);
  return value;
}

export function parsePostingTemplateDescription(response: unknown): PostingTemplateDescription {
  const value = record(response);
  return {
    id: text(value.template_id),
    revision: text(value.template_revision),
    name: text(value.name),
    tableName: text(value.table_name),
    currency: text(value.currency),
    inputs: (Array.isArray(value.inputs) ? value.inputs : []).map((item) => {
      const input = record(item);
      return {
        key: text(input.key),
        label: text(input.label),
        kind: inputKind(input.kind),
        required: input.required === true,
        targetColumnName: input.target_column_name == null ? null : text(input.target_column_name),
      };
    }),
  };
}

function parseReviewedPosting(input: unknown): ReviewedPosting {
  const value = record(input);
  const { templateId, document, date, reviewToken } = value;
  if (typeof templateId !== "string" || typeof document !== "string" || typeof date !== "string"
    || typeof reviewToken !== "string" || !reviewToken) throw new Error("Posting template preview has no review");
  return { templateId, document, date, inputs: Object.fromEntries(Object.entries(record(value.inputs)).map(([key, cell]) => [key, text(cell)])), reviewToken };
}

export function parsePostingTemplatePreview(response: unknown): PostingTemplatePreview {
  return { ...parsePostingTemplateRows(response), reviewed: parseReviewedPosting(record(response).reviewed) };
}

function parsePostingTemplateRows(response: unknown): PostingTemplateRows {
  const value = record(response);
  return {
    currency: text(value.currency),
    rows: (Array.isArray(value.rows) ? value.rows : []).map((item) => {
      const row = record(item);
      return {
        lineId: text(row.template_line_id),
        account: text(row.account),
        side: side(row.side),
        amount: money(row.amount),
        values: Object.fromEntries(Object.entries(record(row.values)).map(([column, cell]) => [column, text(cell)])),
      };
    }),
    totalDebit: money(value.total_debit),
    totalCredit: money(value.total_credit),
  };
}

export function parsePostingTemplateApplied(response: unknown): PostingTemplateApplied {
  const value = record(response);
  return {
    posting: parsePostingTemplateRows(value.posting),
    insertedIds: (Array.isArray(value.inserted_ids) ? value.inserted_ids : []).map(text),
  };
}

// Active templates of one accounting table, from the generic table API's search hits.
export function postingTemplatesFromHits(hits: Array<{ id: string; content_json?: unknown }>): PostingTemplateSummary[] {
  return hits.flatMap((hit) => {
    const row = record(JSON.parse(text(hit.content_json) || "{}"));
    const active = row.active === true || row.active === "true" || row.active === "t";
    return active ? [{ id: String(hit.id), name: text(row.name) || String(hit.id) }] : [];
  });
}

// The request with empty values dropped, so its serialization identifies one preview.
export function postingTemplateRequest(document: string, date: string, values: Record<string, string>): PostingTemplateRequest {
  const inputs = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value !== ""));
  return { document: document.trim(), date, inputs };
}

