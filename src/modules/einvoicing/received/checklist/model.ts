import type { Money } from "@/shared/utils/money";
import type { ReceivedDocument } from "../../api";
import type { ProviderApproval } from "../../postman/model";

/** What a person decided. It counts with us at once, iPoštár may learn about it later. */
export type LocalDecision = {
  approval: ProviderApproval; decided_at: string; decided_by: string; note: string;
  /** iPoštár does not know it yet. The server keeps trying by itself. */
  postman_waiting: boolean;
  /** That iPoštár will never take it and why, for the person to read. The decision counts here all the same. */
  postman_refused: string;
  /** The bank accounts the person said they verified. */
  verified_ibans: string[];
};
/** How far a document is, read from the links as they are now. */
export type ChecklistSummary = {
  /** Linked in a table of a year or marked as not needed. */
  done: number; total: number;
  decision: LocalDecision | null;
  /** A link that was there at the approval is gone, or its record was deleted. What somebody writes into the record does not count. */
  changed_since_decision: boolean;
};

/** As declared in einvoicing.proto. */
export const ItemKind = { Document: 1, Vat: 2, Line: 3 } as const;
export type ItemKind = typeof ItemKind[keyof typeof ItemKind];
export const Field = { Quantity: 1, Amount: 2, Vat: 3 } as const;
export type Field = typeof Field[keyof typeof Field];

/** `display` is how the record is called in its table, `quantity` how much of the item it holds, empty when the program does not know the column. */
export type Link = { profile_name: string; table_name: string; record: string; display: string; quantity: string };
/** A table with a column that can point to the item. `values` are known for a new record, the link itself is among them. */
export type LinkTarget = { profile_name: string; table_name: string; column: string; values: Record<string, string> };
/** A record of one of the targets that may already be the item. `display` is empty when it has no name. */
export type LinkableRecord = { profile_name: string; table_name: string; column: string; record: string; display: string };
/** Compared without the sign, because a credit note turns it round. The texts are quantities, any other field has the two amounts. */
export type Difference = { field: Field; on_document: string; in_tables: string; amount_on_document: Money | null; amount_in_tables: Money | null };
export type Item = {
  kind: ItemKind;
  /** The row the link columns point to. */
  row: string;
  /** As on the document: the number, the VAT rate or the name of the goods. */
  title: string;
  /** Empty when it does not apply. */
  quantity: string; unit: string;
  amount: Money | null;
  /** The tax of a VAT row, whose `amount` is the base. */
  tax: Money | null;
  links: Link[];
  /** Linked in tables the person may not read. */
  linked_elsewhere: boolean;
  not_needed: { marked_at: string; marked_by: string } | null;
  /** Only what the program can compare. Without one nothing is claimed. */
  differences: Difference[];
  targets: LinkTarget[];
  /** Why the program can not create it by itself. */
  not_certain: string;
  /** The record without a link that `not_certain` names. The person decides whether it is the same one. */
  may_be: LinkableRecord | null;
};
export type Checklist = {
  document: ReceivedDocument; items: Item[];
  /** The program can create something now. False also when every open item waits for the person, and `not_certain` says why. */
  can_create_missing: boolean;
  /** Why the document has no items, such as an unknown currency. */
  unavailable: string;
};
