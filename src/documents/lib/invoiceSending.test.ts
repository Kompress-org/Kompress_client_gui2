import assert from "node:assert/strict";
import test from "node:test";
import type { InvoiceRevision, InvoiceSending } from "../../modules/einvoicing/sending.ts";
import { DocumentState, type DocumentSnapshot } from "./documentSnapshot.ts";
import { appendInvoices, createInvoiceSendings } from "./invoiceSending.ts";

type Edition = Pick<DocumentSnapshot, "state" | "document_id" | "version_number" | "invoice_xml">;
const issued = (document_id: string, version_number = 1) => ({
  document_id, version_number, state: DocumentState.Finalized, invoice_xml: { channel: "Peppol" },
}) as Edition;
const sending = (document_revision: InvoiceRevision, state: InvoiceSending["state"]): InvoiceSending => ({
  document_revision, state, can_send: state === 1, can_credit: false, due_date: "", delivery_id: null, delivery_channel: "", environment: 0,
});

test("states belong to the exact edition and are read once", async () => {
  const reads: InvoiceRevision[][] = [];
  const sendings = createInvoiceSendings("A", async (_, revisions) => {
    reads.push(revisions);
    return revisions.filter(item => item.document_id !== "3")
      .map(item => sending(item, item.expected_version_number === 2 ? 9 : 4));
  });
  const documents = [issued("1"), issued("1", 2), issued("3")];
  assert.equal(sendings.lookup(documents[0]), "loading");
  await sendings.load(documents);
  await sendings.load(documents);
  assert.equal(reads.length, 1);
  assert.deepEqual(documents.map(item => {
    const found = sendings.lookup(item);
    return found && typeof found === "object" ? found.state : found;
  }), [4, 9, null]);
});

test("drafts, invoices without XML and a disabled module have no state", async () => {
  const sendings = createInvoiceSendings("A", async () => assert.fail("nothing to read"));
  const documents = [{ ...issued("1"), state: DocumentState.Draft }, { ...issued("2"), invoice_xml: null }] as Edition[];
  await sendings.load(documents);
  for (const document of documents) assert.equal(sendings.lookup(document), null);
  const disabled = createInvoiceSendings("A", null);
  await disabled.load([issued("1")]);
  assert.equal(disabled.lookup(issued("1")), null);
});

test("a failed read is unavailable until a refresh succeeds", async () => {
  let fails = true;
  const sendings = createInvoiceSendings("A", async (_, revisions) => {
    if (fails) throw new Error("offline");
    return revisions.map(item => sending(item, 1));
  });
  let notices = 0;
  sendings.subscribe(() => { notices++; });
  await sendings.load([issued("1")]);
  assert.equal(sendings.lookup(issued("1")), "unavailable");
  fails = false;
  await sendings.refresh();
  assert.deepEqual(sendings.lookup(issued("1")),
    sending({ profile_name: "A", document_id: "1", expected_version_number: 1 }, 1));
  assert.equal(notices, 4);
});

test("a late answer never replaces a newer one", async () => {
  const answers: ((value: InvoiceSending[]) => void)[] = [];
  const sendings = createInvoiceSendings("A", () => new Promise(resolve => { answers.push(resolve); }));
  const revision = { profile_name: "A", document_id: "1", expected_version_number: 1 };
  const first = sendings.load([issued("1")]);
  const second = sendings.refresh();
  answers[1]([sending(revision, 4)]);
  await second;
  answers[0]([sending(revision, 1)]);
  await first;
  const found = sendings.lookup(issued("1"));
  assert.ok(found && typeof found === "object" && found.state === 4 && !found.can_send);
});

test("another page replaces a document that is already shown", () => {
  const row = (document_id: string, revision: number) => ({ document: { document_id }, revision });
  assert.deepEqual(appendInvoices([row("1", 1), row("2", 1)], [row("3", 1), row("1", 2)]),
    [row("2", 1), row("3", 1), row("1", 2)]);
  assert.deepEqual(appendInvoices([row("1", 1)], []), [row("1", 1)]);
});
