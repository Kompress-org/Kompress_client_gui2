import assert from "node:assert/strict";
import test from "node:test";
import { invoiceRecipient, withSendLock } from "./manualSend.ts";

test("rapid confirmation clicks make a single attempt and a timeout never retries it", async () => {
  const lock = { current: false };
  let attempts = 0;
  let timeout!: () => void;
  const send = async () => {
    attempts++;
    await new Promise<void>(resolve => { timeout = resolve; });
    throw new Error("timeout");
  };
  const first = withSendLock(lock, send);
  await withSendLock(lock, send);
  assert.equal(attempts, 1);
  timeout();
  await assert.rejects(first, /timeout/);
  assert.equal(attempts, 1);
  assert.equal(lock.current, false);
  await withSendLock(lock, async () => { attempts++; });
  assert.equal(attempts, 2);
});

test("the pending confirmation is locked and cancellation sends nothing", async () => {
  const lock = { current: false };
  let prompts = 0;
  let attempts = 0;
  const confirm = async () => { prompts++; return false; };
  const action = () => withSendLock(lock, async () => {
    if (await confirm()) attempts++;
  });
  await Promise.all([action(), action()]);
  assert.equal(prompts, 1);
  assert.equal(attempts, 0);
});

test("confirmation uses the UBL customer endpoint in the issued XML, never another party or a nested ID", () => {
  const basic = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";
  const aggregate = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";
  function element(localName: string, children: Element[] = [], textContent = "", scheme = "") {
    return {
      localName, children, textContent, namespaceURI: textContent ? basic : aggregate,
      getAttribute: (name: string) => name === "schemeID" ? scheme : null,
    } as unknown as Element;
  }
  const supplier = element("AccountingSupplierParty", [element("Party", [
    element("EndpointID", [], "supplier", "0245"), element("ID", [], "unrelated"),
  ])]);
  const customer = element("AccountingCustomerParty", [element("Party", [
    element("EndpointID", [], " buyer ", "0245"),
    element("PartyLegalEntity", [element("RegistrationName", [], " Buyer name ")]),
  ])]);
  const root = element("Invoice", [supplier, element("ID", [], "INV-17"), customer]);
  assert.deepEqual(invoiceRecipient(root), { number: "INV-17", name: "Buyer name", participant: "0245:buyer" });
  assert.equal(invoiceRecipient(element("Invoice", [supplier])).participant, undefined);
  assert.equal(invoiceRecipient(element("Invoice", [element("Extension", [customer])])).participant, undefined);
});
