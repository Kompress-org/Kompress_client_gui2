import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

type Permission = string | { identifier: string; allow?: { url?: string; path?: string }[] };

const folder = new URL("../../../src-tauri/capabilities/", import.meta.url);
const permissions = readdirSync(folder).filter(name => name.endsWith(".json"))
  .flatMap(name => (JSON.parse(readFileSync(new URL(name, folder), "utf8")) as { permissions: Permission[] }).permissions)
  .map((permission): Exclude<Permission, string> => typeof permission === "string" ? { identifier: permission } : permission);
const opener = permissions.filter(({ identifier }) => /^(?:opener|shell):/.test(identifier));
const allowed = opener.flatMap(({ allow }) => allow ?? []);

/** The opener compares the whole address with a glob. `*` also covers slashes and `[x]` is one literal character. */
const pattern = (glob: string) => new RegExp(`^${glob.replace(/\[(.)\]|[*.+?^${}()|\\/]/g,
  (found, literal?: string) => found === "*" ? ".*" : `\\${literal ?? found}`)}$`);
const opens = (url: string) => allowed.some(entry => entry.url !== undefined && pattern(entry.url).test(new URL(url).href));

test("a page can open web addresses but no files, folders or programs", () => {
  assert.deepEqual(opener.map(({ identifier }) => identifier), ["opener:allow-open-url"]);
  // No `path`, and no `app` that would let a page choose the program.
  assert.ok(allowed.every(entry => Object.keys(entry).join() === "url"));
});

test("links to registers, provider documentation and the shop may open", () => {
  for (const url of [
    "https://rpo.minv.sk/", "https://ares.gov.cz/", "https://www.gleif.org/", "https://ipostar.app/vyvojari",
    "https://www.financnasprava.sk/sk/elektronicke-sluzby/verejne-sluzby/zoznamy/detail/_3a11bae5-4c60-46fd-b57e-ae0700a98ee7",
    "https://shop.example.com", "https://shop.example.com:8443",
    // The server accepts a shop without encryption only on the same computer.
    "http://localhost", "http://localhost:5199", "http://127.0.0.1", "http://127.0.0.1:5199", "http://[::1]", "http://[::1]:5199",
  ]) assert.ok(opens(url), url);
});

test("pages of the app and other addresses stay closed", () => {
  for (const url of [
    "http://tauri.localhost/#/permissions", "tauri://localhost/#/permissions", "http://shop.example.com", "http://localhost.example.com",
    "file:///etc/passwd", "mailto:someone@example.com", "tel:+421900000000", "javascript:alert(1)",
  ]) assert.ok(!opens(url), url);
});
