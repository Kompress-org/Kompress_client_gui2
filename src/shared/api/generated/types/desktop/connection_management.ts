// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as kompress_app_connection_management_model from "../kompress_app/connection_management_model.ts";

export type AuthResponse = {
  user_id: string;
  role: string;
  username: string;
  permissions_len: number;
  timezone: string;
  phone_country: string;
  server_id: string;
  requires_security_setup: boolean;
};

export type ConnectIntent = "startup" | "retry";

export type ConnectReply = { state: "choose" } | {
  state: "unavailable";
  connection: kompress_app_connection_management_model.Connection | null;
  message: string;
} | {
  state: "identity_changed";
  connection: kompress_app_connection_management_model.Connection;
  expected: string;
  actual: string;
  endpoint: string;
} | {
  state: "sign_in";
  connection: kompress_app_connection_management_model.Connection;
  session_error: string | null;
} | {
  state: "authenticated";
  connection: kompress_app_connection_management_model.Connection;
  session: AuthResponse;
};

export type ConnectionHealth = { state: "signed_out" } | {
  state: "active";
  failure: string | null;
  requires_security_setup: boolean;
};

export type LoginReply = {
  kind: "authenticated";
  session: AuthResponse;
} | { kind: "second_factor" };
