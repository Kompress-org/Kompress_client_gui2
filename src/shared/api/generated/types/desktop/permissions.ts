// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as proto_auth from "../proto/auth.ts";

export type AccessLevel = "none" | "view" | "edit" | "full";

export type GrantChange = {
  object: string;
  level: AccessLevel;
  export: boolean;
  import: boolean;
};

export type Roles = {
  roles: proto_auth.Role[];
};

export type Users = {
  users: proto_auth.UserSummary[];
};
