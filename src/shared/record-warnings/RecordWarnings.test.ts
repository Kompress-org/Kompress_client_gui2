import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../test/loadSource.ts";

const { MemoryRouter } = createRequire(import.meta.url)("react-router-dom") as typeof import("react-router-dom");
const { RecordWarnings } = loadSource("shared/record-warnings/RecordWarnings.tsx") as typeof import("./RecordWarnings");
const { formatLocalDateTime, configureDateOrder } = loadSource("shared/temporal/temporal") as typeof import("../temporal/temporal");

test("the warning shows the other record, its local receipt time and padded total", () => {
  const received = "2026-12-27T13:45:00Z";
  const render = (received_at: string | null) => renderToStaticMarkup(createElement(MemoryRouter, {},
    createElement(RecordWarnings, {
      profile: "global", warnings: [{ kind: { SimilarDocument: {
        table_name: "documents", record_id: "9007199254740993", number: "Ab-7", received_at,
        total: { amount: "10.50", currency: "EUR" },
      } } }],
    })));
  for (const order of ["day-month-year", "year-month-day"]) {
    configureDateOrder(order);
    const html = render(received);
    assert.ok(html.includes(formatLocalDateTime(received, "minute")));
    assert.ok(html.includes("Ab-7") && html.includes("10.50 EUR"));
    assert.ok(html.includes("Open record") && html.includes("#9007199254740993"));
    assert.doesNotMatch(html, /disabled=|⟪/);
  }
  assert.doesNotMatch(render(null), /Received on|null/);
});
