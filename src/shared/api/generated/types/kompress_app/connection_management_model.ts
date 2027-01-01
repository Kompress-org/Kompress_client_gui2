// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type Connection = {
  id: string;
  name: string;
  endpoint: string;
  server_id: string | null;
  last_connected_at: string | null;
  remembered_username: string | null;
  managed: boolean;
};

export type ConnectionInput = {
  id: string;
  name: string;
  endpoint: string;
  server_id?: string | null;
  last_connected_at?: string | null;
  remembered_username?: string | null;
  managed: boolean;
};

export type Registry = {
  version: number;
  default_connection: string | null;
  startup: Startup;
  connections: Connection[];
};

export type Startup = "default_connection" | "ask";
