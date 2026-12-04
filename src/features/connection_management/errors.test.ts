import test from "node:test";
import assert from "node:assert/strict";
import { defaultDeviceLabel, deriveServerName, isAndroidPlatform, normalizeServerAddress, summarizeConnectionError } from "./errors.ts";

test("normalizeServerAddress keeps explicit schemes and blanks", () => {
  assert.equal(normalizeServerAddress(""), "");
  assert.equal(normalizeServerAddress("   "), "");
  assert.equal(normalizeServerAddress("  https://erp.example.com:50051  "), "https://erp.example.com:50051");
  assert.equal(normalizeServerAddress("http://erp.example.com"), "http://erp.example.com");
  assert.equal(normalizeServerAddress("HTTPS://ERP.example.com"), "HTTPS://ERP.example.com");
});

test("normalizeServerAddress uses http only for loopback hosts", () => {
  assert.equal(normalizeServerAddress("localhost:50051"), "http://localhost:50051");
  assert.equal(normalizeServerAddress("LocalHost"), "http://LocalHost");
  assert.equal(normalizeServerAddress("127.0.0.1:50051/api"), "http://127.0.0.1:50051/api");
  assert.equal(normalizeServerAddress("[::1]:50051"), "http://[::1]:50051");
  assert.equal(normalizeServerAddress("::1"), "http://[::1]");
  assert.equal(normalizeServerAddress("erp.example.com:50051"), "https://erp.example.com:50051");
  assert.equal(normalizeServerAddress("erp.example.com/path"), "https://erp.example.com/path");
  assert.equal(normalizeServerAddress("localhost.example.com"), "https://localhost.example.com");
  assert.equal(normalizeServerAddress("192.168.1.10:50051"), "https://192.168.1.10:50051");
  assert.equal(normalizeServerAddress("[2001:db8::1]:50051"), "https://[2001:db8::1]:50051");
});

test("deriveServerName names loopback servers and otherwise uses the hostname", () => {
  assert.equal(deriveServerName("localhost:50051"), "Local server");
  assert.equal(deriveServerName("http://127.0.0.1:50051"), "Local server");
  assert.equal(deriveServerName("[::1]:50051"), "Local server");
  assert.equal(deriveServerName("::1"), "Local server");
  assert.equal(deriveServerName("erp.example.com:50051"), "erp.example.com");
  assert.equal(deriveServerName("https://ERP.Example.com/path"), "erp.example.com");
});

test("deriveServerName falls back to the trimmed input when it cannot be parsed", () => {
  assert.equal(deriveServerName("  bad host name  "), "bad host name");
  assert.equal(deriveServerName(""), "");
});

test("summarizeConnectionError maps every error family to its message keys", () => {
  const cases: Array<[string, string, string]> = [
    ["Server identity changed for office", "identity_changed", "identity"],
    ["Fingerprint no longer matches the saved server", "identity_changed", "identity"],
    ["Remote endpoint requires an HTTPS address", "https_required", "https"],
    ["Plain http is only allowed for loopback; use https", "https_required", "https"],
    ["invalid URI character", "invalid_url", "url"],
    ["relative URL without a base", "invalid_url", "url"],
    ["empty host", "invalid_url", "url"],
    ["invalid port number", "invalid_url", "url"],
    ["Invalid URL", "invalid_url", "url"],
    ["operation timed out", "timeout", "timeout"],
    ["transport error: Timeout expired", "timeout", "timeout"],
    ["Deadline exceeded", "timeout", "timeout"],
    ["dns error: failed", "dns", "dns"],
    ["failed to lookup address information", "dns", "dns"],
    ["Name or service not known", "dns", "dns"],
    ["No such host is known", "dns", "dns"],
    ["nodename nor servname provided", "dns", "dns"],
    ["invalid peer certificate: UnknownIssuer", "tls", "tls"],
    ["TLS error", "tls", "tls"],
    ["SSL routines failed", "tls", "tls"],
    ["handshake failure", "tls", "tls"],
    ["webpki error", "tls", "tls"],
    ["tcp connect error: Connection refused", "refused", "refused"],
    ["ECONNREFUSED", "refused", "refused"],
    ["Os { code: 111, kind: ConnectionRefused }", "refused", "refused"],
    ["Os { code: 61, kind: ConnectionRefused }", "refused", "refused"],
    ["os error 10061", "refused", "refused"],
    ["the target machine actively refused it", "refused", "refused"],
    ["something unexpected happened", "generic", "generic"],
  ];
  for (const [raw, kind, slug] of cases) {
    assert.deepEqual(summarizeConnectionError(raw), {
      kind,
      titleKey: `conn-err-${slug}-title`,
      hintKey: `conn-err-${slug}-hint`,
      detail: raw,
    }, raw);
  }
});

test("summarizeConnectionError trims the detail", () => {
  assert.equal(summarizeConnectionError("  Connection refused \n").detail, "Connection refused");
  assert.equal(summarizeConnectionError("").kind, "generic");
});

test("defaultDeviceLabel detects the Android bridge", () => {
  const scope = globalThis as { window?: unknown };
  assert.equal(scope.window, undefined);
  assert.equal(isAndroidPlatform(), false);
  assert.equal(defaultDeviceLabel(), "Desktop");
  try {
    scope.window = { KompacAndroid: {} };
    assert.equal(isAndroidPlatform(), true);
    assert.equal(defaultDeviceLabel(), "Android");
  } finally {
    delete scope.window;
  }
});
