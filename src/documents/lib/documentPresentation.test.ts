import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../../shared/test/loadSource.ts";
import { DocumentState, type DocumentSnapshot } from "./documentSnapshot.ts";

test("the current invoice stays selected and draft and issued badges keep their own colors", () => {
  const { DocumentBrowser } = loadSource("documents/components/DocumentBrowser.tsx") as typeof import("../components/DocumentBrowser");
  const draft: DocumentSnapshot = {
    document_id: "41", state: DocumentState.Draft, template_version_id: "8", version_number: 1,
    document_version: 1, draft_version: 1, data_json: "{}", source_records: [], history: [],
    created_at: "2026-03-10T09:00:00Z", updated_at: "2026-03-10T09:00:00Z",
  };
  const html = renderToStaticMarkup(createElement(DocumentBrowser, {
    docs: [draft, { ...draft, document_id: "42", state: DocumentState.Finalized }],
    selected: "42", name: () => "Invoices", busy: false, disabled: false, onOpen() {},
  }));
  const rows = html.split("<tbody")[1].match(/<tr\b.*?<\/tr>/g) ?? [];
  assert.equal(rows.length, 2);
  assert.doesNotMatch(rows[0], /data-state="selected"/);
  assert.match(rows[0], /hover:bg-cursorline.*bg-warning-surface text-warning-surface-foreground.*Draft/);
  assert.match(rows[1], /data-state="selected".*aria-current="true".*bg-success-surface text-success-surface-foreground.*Issued/);
});
