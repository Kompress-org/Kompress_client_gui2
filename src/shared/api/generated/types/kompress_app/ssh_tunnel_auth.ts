// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type SshTunnelAuthInput = { kind: "auto" } | {
  kind: "private_key";
  private_key_pem: string;
  passphrase?: string | null;
} | {
  kind: "password";
  password: string;
} | {
  kind: "agent";
  socket?: string | null;
};

export type SshTunnelAuthKind = "auto" | "private_key" | "password" | "agent";

export type SshTunnelAuthStatus = {
  kind: SshTunnelAuthKind;
  has_passphrase: boolean;
  agent_socket: string | null;
  key_fingerprint: string | null;
};
