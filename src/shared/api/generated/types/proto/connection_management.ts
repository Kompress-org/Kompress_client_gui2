// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export const ClientKind = { Unspecified: 0, Desktop: 1, Tui: 2, Web: 3 } as const;
export type ClientKind = (typeof ClientKind)[keyof typeof ClientKind];

export type DeviceSession = {
  id: string;
  user_id: string;
  device_label: string;
  kind: ClientKind;
  client_version: string;
  created_at: string;
  last_activity_at: string;
  expires_at: string;
  current: boolean;
  revoked: boolean;
};
