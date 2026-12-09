import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSshEndpoint,
  defaultDeviceLabel,
  deriveServerName,
  isAndroidPlatform,
  isSshEndpoint,
  normalizeServerAddress,
  parseSshEndpointParts,
  parseSshHostKeyMismatch,
  summarizeConnectionError,
} from "./errors.ts";

test("normalizeServerAddress keeps explicit schemes and blanks", () => {
  assert.equal(normalizeServerAddress(""), "");
  assert.equal(normalizeServerAddress("   "), "");
  assert.equal(normalizeServerAddress("  https://erp.example.com:50051  "), "https://erp.example.com:50051");
  assert.equal(normalizeServerAddress("http://erp.example.com"), "http://erp.example.com");
  assert.equal(normalizeServerAddress("HTTPS://ERP.example.com"), "HTTPS://ERP.example.com");
  assert.equal(normalizeServerAddress("  ssh://alice@erp.example.com  "), "ssh://alice@erp.example.com");
  assert.equal(normalizeServerAddress("SSH://alice@erp.example.com:2222/10.0.0.5:50051"), "SSH://alice@erp.example.com:2222/10.0.0.5:50051");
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

test("deriveServerName extracts the host from ssh endpoints", () => {
  assert.equal(deriveServerName("ssh://alice@erp.example.com"), "erp.example.com");
  assert.equal(deriveServerName("ssh://alice@erp.example.com:2222/10.0.0.5:50051"), "erp.example.com");
  assert.equal(deriveServerName("ssh://alice@[2001:db8::1]:2222/127.0.0.1:50051"), "2001:db8::1");
  assert.equal(deriveServerName("  ssh://  "), "ssh://");
});

test("isSshEndpoint detects ssh:// endpoints case-insensitively", () => {
  assert.equal(isSshEndpoint("ssh://alice@erp.example.com"), true);
  assert.equal(isSshEndpoint("  SSH://alice@erp.example.com:2222  "), true);
  assert.equal(isSshEndpoint("https://erp.example.com"), false);
  assert.equal(isSshEndpoint("erp.example.com"), false);
  assert.equal(isSshEndpoint(""), false);
});

test("parseSshEndpointParts parses full, minimal, IPv6, and invalid endpoints", () => {
  assert.deepEqual(parseSshEndpointParts("ssh://alice@erp.example.com:2222/10.0.0.5:50051"), {
    username: "alice",
    host: "erp.example.com",
    port: "2222",
    remoteTarget: "10.0.0.5:50051",
  });
  assert.deepEqual(parseSshEndpointParts("ssh://alice@erp.example.com"), {
    username: "alice",
    host: "erp.example.com",
    port: "22",
    remoteTarget: "127.0.0.1:50051",
  });
  assert.deepEqual(parseSshEndpointParts("ssh://alice@[2001:db8::1]:2200/[::1]:50052"), {
    username: "alice",
    host: "2001:db8::1",
    port: "2200",
    remoteTarget: "[::1]:50052",
  });
  assert.deepEqual(parseSshEndpointParts("ssh://user%40corp@erp.example.com/"), {
    username: "user@corp",
    host: "erp.example.com",
    port: "22",
    remoteTarget: "127.0.0.1:50051",
  });
  const defaults = { username: "", host: "", port: "22", remoteTarget: "127.0.0.1:50051" };
  assert.deepEqual(parseSshEndpointParts(""), defaults);
  assert.deepEqual(parseSshEndpointParts("https://erp.example.com:50051"), defaults);
  assert.deepEqual(parseSshEndpointParts("ssh://"), defaults);
});

test("buildSshEndpoint produces canonical ssh:// endpoints", () => {
  assert.equal(
    buildSshEndpoint({ username: "alice", host: "erp.example.com", port: "22", remoteTarget: "127.0.0.1:50051" }),
    "ssh://alice@erp.example.com",
  );
  assert.equal(
    buildSshEndpoint({ username: "alice", host: "erp.example.com", port: "", remoteTarget: "" }),
    "ssh://alice@erp.example.com",
  );
  assert.equal(
    buildSshEndpoint({ username: "alice", host: "erp.example.com", port: "2222", remoteTarget: "127.0.0.1:50051" }),
    "ssh://alice@erp.example.com:2222",
  );
  assert.equal(
    buildSshEndpoint({ username: "alice", host: "erp.example.com", port: "22", remoteTarget: "/10.0.0.5:50051" }),
    "ssh://alice@erp.example.com/10.0.0.5:50051",
  );
  assert.equal(
    buildSshEndpoint({ username: "alice", host: "2001:db8::1", port: "2222", remoteTarget: "127.0.0.1:50051" }),
    "ssh://alice@[2001:db8::1]:2222",
  );
  assert.equal(
    buildSshEndpoint({ username: "alice", host: "[2001:db8::1]", port: "22", remoteTarget: "" }),
    "ssh://alice@[2001:db8::1]",
  );
  assert.equal(
    buildSshEndpoint({ username: "", host: "erp.example.com", port: "22", remoteTarget: "127.0.0.1:50051" }),
    "",
  );
  assert.equal(
    buildSshEndpoint({ username: "alice", host: "   ", port: "22", remoteTarget: "127.0.0.1:50051" }),
    "",
  );
  const roundTripped = "ssh://alice@[2001:db8::1]:2222/10.0.0.5:50051";
  assert.equal(buildSshEndpoint(parseSshEndpointParts(roundTripped)), roundTripped);
});

test("parseSshHostKeyMismatch extracts hostPort, expected, and actual fingerprints", () => {
  assert.deepEqual(
    parseSshHostKeyMismatch(
      "SSH host key changed for erp.example.com:22: expected SHA256:aaa111, got SHA256:bbb222",
    ),
    {
      hostPort: "erp.example.com:22",
      expected: "SHA256:aaa111",
      actual: "SHA256:bbb222",
    },
  );
  assert.deepEqual(
    parseSshHostKeyMismatch(
      "Tunnel failed: ssh host key changed for [2001:db8::1]:2222: expected SHA256:old+key/1=, got SHA256:new+key/2=.\nConfirm before reconnecting.",
    ),
    {
      hostPort: "[2001:db8::1]:2222",
      expected: "SHA256:old+key/1=",
      actual: "SHA256:new+key/2=",
    },
  );
  assert.equal(parseSshHostKeyMismatch("Server identity changed for office"), null);
  assert.equal(parseSshHostKeyMismatch(""), null);
});

test("summarizeConnectionError maps every error family to its message keys", () => {
  const cases: Array<[string, string, string]> = [
    ["SSH host key changed for erp.example.com:22: expected SHA256:a, got SHA256:b", "ssh_host_key", "ssh-host-key"],
    ["Host key mismatch: server identity could not be verified", "ssh_host_key", "ssh-host-key"],
    ["SSH host key verification failed", "ssh_host_key", "ssh-host-key"],
    ["SSH authentication failed for alice@erp.example.com", "ssh_auth", "ssh-auth"],
    ["SSH auth rejected by server", "ssh_auth", "ssh-auth"],
    ["Permission denied (publickey,password)", "ssh_auth", "ssh-auth"],
    ["Invalid passphrase for encrypted key", "ssh_auth", "ssh-auth"],
    ["Failed to parse private key", "ssh_auth", "ssh-auth"],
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
    scope.window = { KompressAndroid: {} };
    assert.equal(isAndroidPlatform(), true);
    assert.equal(defaultDeviceLabel(), "Android");
  } finally {
    delete scope.window;
  }
});
