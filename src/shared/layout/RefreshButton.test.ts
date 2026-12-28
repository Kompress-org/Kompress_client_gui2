import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "../test/loadSource.ts";

const { RefreshButton } = loadSource("shared/layout/RefreshButton") as typeof import("./RefreshButton");
const i18n = loadSource("i18n") as typeof import("../../i18n");
const onRefresh = () => {};

test("refresh uses the common localized label and stock outline icon in every language", () => {
  const document = Object.getOwnPropertyDescriptor(globalThis, "document");
  const language = i18n.getLanguage();
  Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });
  try {
    for (const locale of ["en", "sk", "cs", "hu"]) {
      i18n.initializeLanguage(locale);
      const html = renderToStaticMarkup(createElement(RefreshButton, { onRefresh }));
      assert.match(html, /type="button"/);
      assert.match(html, /data-variant="outline"/);
      assert.match(html, /data-size="default"/);
      assert.match(html, /\bw-fit\b/);
      assert.match(html, /refresh-icon-spin/);
      assert.equal(html.replace(/<[^>]+>/g, ""), i18n.translate("common-refresh"));
    }
  } finally {
    i18n.initializeLanguage(language);
    if (document) Object.defineProperty(globalThis, "document", document);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("refresh can fill the login panel without changing the stock button", () => {
  const html = renderToStaticMarkup(createElement(RefreshButton, { className: "w-full", onRefresh }));
  assert.match(html, /\bw-full\b/);
  assert.doesNotMatch(html, /\bw-fit\b/);
  assert.match(html, /data-variant="outline"/);
  assert.match(html, /refresh-icon-spin/);
  assert.equal(html.replace(/<[^>]+>/g, ""), i18n.translate("common-refresh"));
});

test("refresh keeps its label and form association while busy", () => {
  const html = renderToStaticMarkup(createElement(RefreshButton, {
    type: "submit", form: "filters", loading: true, onRefresh,
  }));
  assert.match(html, /type="submit"/);
  assert.match(html, /form="filters"/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /aria-disabled="true"/);
  assert.equal(html.replace(/<[^>]+>/g, ""), i18n.translate("common-refresh"));
});

test("blocked record refresh remains focusable and explains the restriction", () => {
  const html = renderToStaticMarkup(createElement(RefreshButton, {
    blocked: { reason: "Saved version", explain: () => {} }, onRefresh,
  }));
  assert.match(html, /title="Saved version"/);
  assert.match(html, /aria-disabled="true"/);
  assert.doesNotMatch(html, /\sdisabled=/);
});
