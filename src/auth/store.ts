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

export const useAuth = create<AuthState>((set) => ({
  authenticated: false,
  requiresSecuritySetup: false,
  setRequiresSecuritySetup: (requiresSecuritySetup) => set({ requiresSecuritySetup }),
  enrollmentCodes: [],
  setEnrollmentCodes: (enrollmentCodes) => set({ enrollmentCodes }),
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
  setPermissions: (permissions) => set((state) => {
    const same = state.permissions.length === permissions.length && permissions.every(({ object, action }, index) =>
      object === state.permissions[index].object && action === state.permissions[index].action);
    return same ? state : { permissions };
  }),
  setBusy: (busy) => set({ busy }),
  setStatus: (statusMessage) => set({ statusMessage }),
  clear: () => set({ authenticated: false, requiresSecuritySetup: false, enrollmentCodes: [], serverId: "", userId: "", username: "", role: "", timezone: "", phoneCountry: "", permissions: [] }),
}));
