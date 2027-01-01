// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type AgentKey = {
  fingerprint: string;
  public_key: string;
};

export type AgentKeys = {
  socket: string;
  keys: AgentKey[];
};

export type AgentOptionsInput = {
  socket?: string | null;
};
