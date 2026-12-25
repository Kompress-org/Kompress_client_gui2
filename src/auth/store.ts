import { create } from "zustand";

export type Permission = { object: string; action: string };

export type AuthState = {
  authenticated: boolean;
  requiresSecuritySetup: boolean;
  setRequiresSecuritySetup: (required: boolean) => void;
  enrollmentCodes: string[];
  setEnrollmentCodes: (codes: string[]) => void;
  serverId: string;
  userId: string;
  username: string;
  role: string;
  timezone: string;
  phoneCountry: string;
  permissions: Permission[];
  busy: boolean;
  statusMessage: string;
  setAuthenticated: (v: boolean) => void;
  setUser: (u: string, r: string, timezone?: string, phoneCountry?: string, serverId?: string, userId?: string) => void;
  setPermissions: (p: Permission[]) => void;
  setBusy: (b: boolean) => void;
  setStatus: (s: string) => void;
  clear: () => void;
};

function samePermissions(left: Permission[], right: Permission[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i].object !== right[i].object || left[i].action !== right[i].action) return false;
  }
  return true;
}

function sameStrings(left: string[], right: string[]): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

export const useAuth = create<AuthState>((set) => ({
  authenticated: false,
  requiresSecuritySetup: false,
  setRequiresSecuritySetup: (requiresSecuritySetup) => set({ requiresSecuritySetup }),
  enrollmentCodes: [],
  setEnrollmentCodes: (enrollmentCodes) => set((state) => (
    sameStrings(state.enrollmentCodes, enrollmentCodes) ? state : { enrollmentCodes }
  )),
  serverId: "",
  userId: "",
  username: "",
  role: "",
  timezone: "",
  phoneCountry: "",
  permissions: [],
  busy: false,
  statusMessage: "",
  setAuthenticated: (authenticated) => set({ authenticated }),
  setUser: (username, role, timezone = "", phoneCountry = "", serverId = "", userId = "") => set({ username, role, timezone, phoneCountry, serverId, userId }),
  setPermissions: (permissions) => set((state) => (
    samePermissions(state.permissions, permissions) ? state : { permissions }
  )),
  setBusy: (busy) => set({ busy }),
  setStatus: (statusMessage) => set({ statusMessage }),
  clear: () => set({ authenticated: false, requiresSecuritySetup: false, enrollmentCodes: [], serverId: "", userId: "", username: "", role: "", timezone: "", phoneCountry: "", permissions: [] }),
}));
