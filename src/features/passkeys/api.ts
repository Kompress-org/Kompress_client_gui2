import { invoke as rawInvoke } from "@tauri-apps/api/core";
import { beginRequest } from "@/features/connection_management/context";

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const request = beginRequest();
  try { const result = await rawInvoke<T>(command, args); request.check(); return result; }
  finally { request.finish(); }
}
export type Passkey = { id: string; label: string; created_at_unix_seconds: number; last_used_at_unix_seconds: number | null };
export const passkeysApi = {
  list: () => invoke<Passkey[]>("passkeys_list"),
  register: (label: string, currentPassword: string) => invoke<void>("passkeys_register", { label, currentPassword }),
  remove: (id: string) => invoke<void>("passkeys_remove", { id }),
};
