import { create } from "zustand";
import type { Connection } from "@/connection_management/api";

export type ConnectionState = {
  endpoint: string;
  status: "connecting" | "ready" | "error" | "choose";
  active: Connection | null;
  sessionError: string;
  error: string;
  identityChange: { connectionId: string; expected: string; actual: string; endpoint: string } | null;
  busy: boolean;
  setEndpoint: (v: string) => void;
  setStatus: (s: ConnectionState["status"], error?: string) => void;
  setBusy: (b: boolean) => void;
  setActive: (connection: Connection | null) => void;
  setSessionError: (message: string) => void;
  setIdentityChange: (change: ConnectionState["identityChange"]) => void;
};

export const useConnection = create<ConnectionState>((set) => ({
  endpoint: "",
  active: null,
  sessionError: "",
  status: "connecting",
  error: "",
  identityChange: null,
  busy: false,
  setEndpoint: (endpoint) => set({ endpoint }),
  setStatus: (status, error = "") => set({ status, error }),
  setBusy: (busy) => set({ busy }),
  setActive: (active) => set({ active, endpoint: active?.endpoint ?? "" }),
  setSessionError: (sessionError) => set({ sessionError }),
  setIdentityChange: (identityChange) => set({ identityChange }),
}));
