import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadSource } from "../../shared/test/loadSource.ts";

const { initializeLanguage, translateError } = loadSource("i18n") as typeof import("../../i18n");
// The desktop sets the language of the page. Node has no page.
Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: {} } });

/**
 * A Slovak user whose invoice cannot be sent, for example because the buyer has no electronic
 * address, reads the reason in English. The sentences are taken from the server's source, so the
 * test also passes when the server takes them from its catalogue instead.
 */
test("D-13 routing errors that block sending are translated to Slovak", () => {
  initializeLanguage("sk");
  const known = "'cbc:ID' is required";
  assert.notEqual(translateError(known), known, "setup: a server text from the catalogue is translated");
  const source = readFileSync(new URL("../../../../server/src/modules/einvoicing/postman/routing.rs", import.meta.url), "utf8");
  assert.match(source, /fn participants\(/, "setup: the routing code has moved");
  const sentences = [...source.matchAll(/"((?:the document|The Self-Billing)[^"]*)"/g)]
    .map(match => match[1].replace(/\{[^}]*\}/g, "cac:AccountingCustomerParty/cac:Party/cbc:EndpointID"));
  const english = sentences.filter(text => translateError(text) === text);
  assert.deepEqual(english, [], "D-13: these reasons reach a Slovak user in English");
});
