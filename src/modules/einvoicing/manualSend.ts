const aggregate = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";
const basic = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";

function child(parent: Element | undefined, namespace: string, local: string) {
  return parent && Array.from(parent.children).find(element =>
    element.namespaceURI === namespace && element.localName === local);
}

// Follow the same direct UBL children as the provider routing code. Never
// substitute a supplier, payee or the current contents of the source record.
export function invoiceRecipient(root: Element) {
  const customer = child(root, aggregate, "AccountingCustomerParty");
  const party = child(customer, aggregate, "Party");
  const legal = child(party, aggregate, "PartyLegalEntity");
  const name = child(legal, basic, "RegistrationName")?.textContent?.trim()
    || child(child(party, aggregate, "PartyName"), basic, "Name")?.textContent?.trim();
  const address = child(party, basic, "EndpointID");
  const scheme = address?.getAttribute("schemeID")?.trim();
  const value = address?.textContent?.trim();
  return {
    number: child(root, basic, "ID")?.textContent?.trim(),
    name,
    participant: scheme && value ? `${scheme}:${value}` : undefined,
  };
}

export function submissionSummary(xml: string, httpEndpoint?: string) {
  const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
  const { number, name, participant } = invoiceRecipient(root);
  let recipient = participant;
  if (httpEndpoint) {
    // HTTP channels may use a non-UBL mapping. Never expose a URL path or credentials.
    const url = URL.canParse(httpEndpoint) ? new URL(httpEndpoint) : null;
    recipient = url && (url.protocol === "https:" || url.protocol === "http:") ? url.origin : undefined;
  }
  return { number, recipient: recipient && [name, recipient].filter(Boolean).join(" · ") };
}

// Acquire before the first await. React may not have rendered the disabled button yet.
export async function withSendLock(lock: { current: boolean }, work: () => Promise<void>) {
  if (lock.current) return;
  lock.current = true;
  try { await work(); }
  finally { lock.current = false; }
}
