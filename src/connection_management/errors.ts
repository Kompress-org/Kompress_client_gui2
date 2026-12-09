export type ConnectionErrorKind =
  | "refused"
  | "timeout"
  | "dns"
  | "tls"
  | "https_required"
  | "invalid_url"
  | "identity_changed"
  | "ssh_auth"
  | "ssh_host_key"
  | "generic";

export type ConnectionErrorSummary = {
  kind: ConnectionErrorKind;
  titleKey: string;
  hintKey: string;
  detail: string;
};

export type SshEndpointParts = {
  username: string;
  host: string;
  port: string;
  remoteTarget: string;
};

export type SshHostKeyMismatch = {
  hostPort: string;
  expected: string;
  actual: string;
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const DEFAULT_SSH_PORT = "22";
const DEFAULT_SSH_REMOTE_TARGET = "127.0.0.1:50051";
const SSH_HOST_KEY_MISMATCH_RE =
  /ssh host key changed for\s+(.+?):\s*expected\s+([^\s,]+),\s*got\s+([^\s,;()]+)/i;

export function isSshEndpoint(endpoint: string): boolean {
  return /^ssh:\/\//i.test(endpoint.trim());
}

export function parseSshEndpointParts(endpoint: string): SshEndpointParts {
  const defaults: SshEndpointParts = {
    username: "",
    host: "",
    port: DEFAULT_SSH_PORT,
    remoteTarget: DEFAULT_SSH_REMOTE_TARGET,
  };
  const trimmed = endpoint.trim();
  if (!isSshEndpoint(trimmed)) return defaults;
  try {
    const url = new URL(trimmed);
    const rawHost = url.hostname;
    if (!rawHost) return defaults;
    const host =
      rawHost.startsWith("[") && rawHost.endsWith("]")
        ? rawHost.slice(1, -1)
        : rawHost;
    let username = url.username;
    try {
      username = decodeURIComponent(username);
    } catch {
      // Keep the raw username if it is not valid percent-encoding.
    }
    const port = url.port || DEFAULT_SSH_PORT;
    const remoteTarget = url.pathname.replace(/^\/+/, "") || DEFAULT_SSH_REMOTE_TARGET;
    return { username, host, port, remoteTarget };
  } catch {
    return defaults;
  }
}

export function buildSshEndpoint(parts: SshEndpointParts): string {
  const username = parts.username.trim();
  const host = parts.host.trim();
  if (!username || !host) return "";
  const port = parts.port.trim();
  const remoteTarget = parts.remoteTarget.trim().replace(/^\/+/, "");
  const formattedHost =
    host.startsWith("[") && host.endsWith("]")
      ? host
      : host.includes(":")
        ? `[${host}]`
        : host;
  const portSuffix = port && port !== DEFAULT_SSH_PORT ? `:${port}` : "";
  const targetSuffix =
    remoteTarget && remoteTarget !== DEFAULT_SSH_REMOTE_TARGET
      ? `/${remoteTarget}`
      : "";
  return `ssh://${encodeURIComponent(username)}@${formattedHost}${portSuffix}${targetSuffix}`;
}

export function parseSshHostKeyMismatch(raw: string): SshHostKeyMismatch | null {
  const match = SSH_HOST_KEY_MISMATCH_RE.exec(raw);
  if (!match) return null;
  const hostPort = match[1].trim();
  const expected = match[2].trim();
  const actual = match[3].trim().replace(/\.+$/, "");
  if (!hostPort || !expected || !actual) return null;
  return { hostPort, expected, actual };
}

export function isAndroidPlatform(): boolean {
  if (typeof window === "undefined") return false;
  if ((window as { KompressAndroid?: unknown }).KompressAndroid) return true;
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent ?? "";
  return /android/i.test(userAgent);
}

export function defaultDeviceLabel(): string {
  return isAndroidPlatform() ? "Android" : "Desktop";
}

/** Host part of a scheme-less address such as `erp.local:50051/path`, `[::1]:50051` or `::1`. */
function addressHost(address: string): string {
  const authority = address.split(/[/?#]/, 1)[0];
  if (authority.startsWith("[")) {
    const end = authority.indexOf("]");
    return end === -1 ? authority : authority.slice(0, end + 1);
  }
  // More than one colon without brackets can only be a bare IPv6 literal.
  if ((authority.match(/:/g)?.length ?? 0) > 1) return authority;
  return authority.split(":", 1)[0];
}

export function normalizeServerAddress(input: string): string {
  const trimmed = input.trim();
  if (trimmed === "") return "";
  if (/^https?:\/\//i.test(trimmed) || isSshEndpoint(trimmed)) return trimmed;
  const host = addressHost(trimmed);
  const bareIpv6 = !host.startsWith("[") && host.includes(":");
  // A bare IPv6 literal must be bracketed to form a valid URL.
  const address = bareIpv6 ? `[${host}]${trimmed.slice(host.length)}` : trimmed;
  const scheme = LOOPBACK_HOSTS.has(host.toLowerCase()) ? "http://" : "https://";
  return `${scheme}${address}`;
}

export function deriveServerName(endpoint: string): string {
  const trimmed = endpoint.trim();
  if (isSshEndpoint(trimmed)) {
    const { host } = parseSshEndpointParts(trimmed);
    return host || trimmed;
  }
  try {
    const url = new URL(normalizeServerAddress(trimmed));
    if (LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) return "Local server";
    return url.hostname;
  } catch {
    return trimmed;
  }
}

const SUMMARIES: Record<ConnectionErrorKind, Omit<ConnectionErrorSummary, "detail">> = {
  ssh_host_key: { kind: "ssh_host_key", titleKey: "conn-err-ssh-host-key-title", hintKey: "conn-err-ssh-host-key-hint" },
  ssh_auth: { kind: "ssh_auth", titleKey: "conn-err-ssh-auth-title", hintKey: "conn-err-ssh-auth-hint" },
  identity_changed: { kind: "identity_changed", titleKey: "conn-err-identity-title", hintKey: "conn-err-identity-hint" },
  https_required: { kind: "https_required", titleKey: "conn-err-https-title", hintKey: "conn-err-https-hint" },
  invalid_url: { kind: "invalid_url", titleKey: "conn-err-url-title", hintKey: "conn-err-url-hint" },
  timeout: { kind: "timeout", titleKey: "conn-err-timeout-title", hintKey: "conn-err-timeout-hint" },
  dns: { kind: "dns", titleKey: "conn-err-dns-title", hintKey: "conn-err-dns-hint" },
  tls: { kind: "tls", titleKey: "conn-err-tls-title", hintKey: "conn-err-tls-hint" },
  refused: { kind: "refused", titleKey: "conn-err-refused-title", hintKey: "conn-err-refused-hint" },
  generic: { kind: "generic", titleKey: "conn-err-generic-title", hintKey: "conn-err-generic-hint" },
};

function includesAny(text: string, needles: readonly string[]): boolean {
  return needles.some((needle) => text.includes(needle));
}

function classify(text: string): ConnectionErrorKind {
  if (includesAny(text, ["ssh host key", "host key changed", "host key mismatch"])) return "ssh_host_key";
  if (includesAny(text, ["ssh authentication", "ssh auth", "permission denied (publickey", "passphrase", "private key"])) return "ssh_auth";
  if (includesAny(text, ["identity", "no longer matches"])) return "identity_changed";
  if (text.includes("requires an https") || (text.includes("https") && text.includes("loopback"))) return "https_required";
  if (includesAny(text, ["invalid uri", "relative url", "empty host", "invalid port", "invalid url"])) return "invalid_url";
  if (includesAny(text, ["timed out", "timeout", "deadline"])) return "timeout";
  if (includesAny(text, ["dns", "lookup", "name or service not known", "no such host", "nodename"])) return "dns";
  if (includesAny(text, ["certificate", "tls", "ssl", "handshake", "webpki"])) return "tls";
  if (includesAny(text, ["connection refused", "econnrefused", "os { code: 111", "os { code: 61", "10061", "actively refused"])) return "refused";
  return "generic";
}

export function summarizeConnectionError(raw: string): ConnectionErrorSummary {
  return { ...SUMMARIES[classify(raw.toLowerCase())], detail: raw.trim() };
}
