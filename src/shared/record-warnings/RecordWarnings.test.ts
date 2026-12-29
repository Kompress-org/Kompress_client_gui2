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
    assert.ok(html.includes("Open record") && !html.includes("9007199254740993"));
    assert.doesNotMatch(html, /disabled=|⟪/);
  }
  assert.doesNotMatch(render(null), /Received on|null/);
});

test("IBAN advice comes first and new warning codes keep their text in both views", () => {
  for (const compact of [false, true]) {
    const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(RecordWarnings, {
      profile: "global", compact, warnings: [
        { kind: { ProviderWarning: { code: 0, severity: 0, unknown_code: "new_code", message: "Please verify" } } },
        { kind: { ProviderWarning: { code: 1, severity: 1, unknown_code: "", message: "…5671" } } },
        { kind: { ProviderWarning: { code: 2, severity: 1, unknown_code: "", message: "New" } } },
        { kind: { ProviderWarning: { code: 3, severity: 1, unknown_code: "", message: "Sender" } } },
      ],
    })));
    // The first invoice of a supplier is only told, also when the postman calls it a warning.
    assert.equal(html.match(/dark:text-red-200/g)?.length, 2);
    assert.match(html, /<details[^>]*text-muted-foreground[^>]*><summary class="cursor-pointer">First invoice from this supplier/);
    assert.ok(html.includes("Message from the digital postman"));
    assert.ok(html.indexOf("Check with the supplier before paying") < html.indexOf("new_code"));
    assert.match(html, /Please verify/);
    assert.match(html, /…5671/);
    assert.equal(html.includes("open=\"\""), !compact);
  }
});

test("unknown provider codes use the same severity in the received row and before Allow", () => {
  for (const severity of [0, 1] as const) {
    for (const inline of [true, false]) {
      const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(RecordWarnings, {
        profile: "global", inline, compact: inline, warnings: [
          { kind: { ProviderWarning: { code: 0, severity, unknown_code: "future_code", message: "Verify the supplier" } } },
        ],
      })));
      assert.ok(html.includes("Verify the supplier"));
      assert.equal(html.includes("future_code"), !inline);
      for (const marker of ["text-red-800", "dark:text-red-200", "border-red-600", "dark:bg-red-950", "lucide-triangle-alert"]) {
        assert.equal(html.includes(marker), severity === 1, marker);
      }
    }
  }
});

test("warnings that could not be checked are named before Allow and forbid nothing", () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(RecordWarnings, {
    profile: "global", warnings: [{ kind: { UncheckedWarnings: {} } }],
  })));
  assert.match(html, /dark:text-amber-200/);
  assert.match(html, /warnings could not be checked just now/);
  assert.doesNotMatch(html, /disabled=|rejection/);
});

test("rejection is advice before Allow", () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(RecordWarnings, {
    profile: "global", warnings: [{ kind: { RejectedDocument: {} } }],
  })));
  assert.match(html, /dark:text-amber-200/);
  assert.match(html, /A rejection was recorded for this document\. Review it before allowing it\./);
  assert.doesNotMatch(html, /disabled=|\b(?:sent|delivered|received by the supplier)\b/i);
});
