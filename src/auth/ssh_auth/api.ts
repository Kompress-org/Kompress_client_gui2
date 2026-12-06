import { invoke, type LoginReply } from "@/shared/api/transport";
export type AgentOptions = { socket: string | null };
export type AgentKey = { fingerprint: string; public_key: string };
export type AgentKeys = { socket: string; keys: AgentKey[] };
export type RegisteredKey = { id: string; label: string; fingerprint: string };
export const sshAuth = {
  agentKeys: (agent: AgentOptions) => invoke<AgentKeys>("ssh_agent_keys", { agent }),
  login: (username: string, fingerprint: string, agent: AgentOptions, remember: boolean, deviceLabel: string) =>
    invoke<LoginReply>("ssh_login", { username, fingerprint, agent, remember, deviceLabel }),
  verify: (fingerprint: string, agent: AgentOptions) => invoke<void>("ssh_verify", { fingerprint, agent }),
  register: (fingerprint: string, agent: AgentOptions, label: string, currentPassword: string) =>
    invoke<void>("ssh_register_key", { fingerprint, agent, label, currentPassword }),
  list: (userId = "") => invoke<RegisteredKey[]>("ssh_registered_keys", { userId }),
  remove: (id: string, currentPassword: string, userId = "") => invoke<boolean>("ssh_remove_key", { id, currentPassword, userId }),
};
