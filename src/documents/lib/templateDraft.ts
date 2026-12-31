import type { ExistingTextTables } from "./invoiceHydration.ts";

// Editing the text temporarily removes the table match while the new outline loads.
// Reuse a parent link only for the same list and pair of tables.
export function attachmentLinkKey(root: string, { scope, table, parent }: ExistingTextTables["lists"][number]) {
  return JSON.stringify([root, scope, table, parent]);
}

export function attachmentChoices(match: ExistingTextTables, parentLinks: Record<string, string>): Record<string, string> {
  return Object.fromEntries(match.lists.map(list => {
    const link = parentLinks[attachmentLinkKey(match.root, list)];
    return [list.scope, list.links.includes(link) ? link : ""];
  }));
}

export function importedText(source: string) {
  return source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}
