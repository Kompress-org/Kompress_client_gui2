export type Role = string;
export type Permission = { object: string; action: string };

export function isAdminRole(role: Role): boolean {
  return role === "admin" || role === "superadmin";
}

function objectMatches(pattern: string, object: string): boolean {
  const star = pattern.endsWith("*");
  if (star) return object.startsWith(pattern.slice(0, -1));
  return pattern === object;
}

export function permissionsPermit(perms: Permission[], object: string, action: string): boolean {
  return perms.some((p) => p.action === action && objectMatches(p.object, object));
}

// Structural plane. Mirrors web/src/authz.rs and server/policy.rs ADMIN_AREAS.
export const STRUCT_TABLE = "struct:table";
export const STRUCT_PROFILE = "struct:profile";
export const STRUCT_SCRIPT = "struct:script";
export const STRUCT_VALIDATION = "struct:validation";
export const STRUCT_ROLE = "struct:role";
export const STRUCT_USER = "struct:user";
export const STRUCT_ACCOUNTING = "struct:accounting";
export const STRUCT_BACKUP = "struct:backup";
export const DIAGNOSTICS_INTERNAL_ERRORS = "diagnostics:internal-errors";

export function canManage(perms: Permission[], area: string): boolean {
  return permissionsPermit(perms, area, "manage");
}

export function canOpenAdmin(perms: Permission[]): boolean {
  return [STRUCT_PROFILE, STRUCT_TABLE, STRUCT_SCRIPT, STRUCT_VALIDATION, STRUCT_ROLE, STRUCT_USER, STRUCT_ACCOUNTING]
    .some((a) => canManage(perms, a));
}

export function canOpenPermissions(perms: Permission[]): boolean {
  return canManage(perms, STRUCT_ROLE) || canManage(perms, STRUCT_USER);
}

export function canManageBackup(perms: Permission[]): boolean {
  return canManage(perms, STRUCT_BACKUP);
}

export function canTransferAnything(perms: Permission[], action: "import" | "export"): boolean {
  return perms.some((p) => p.action === action && p.object.startsWith("data:"));
}

export function canReadExchangeRates(perms: Permission[]): boolean {
  return permissionsPermit(perms, "exchange-rates:*", "read");
}

export function canReadJournal(perms: Permission[], profile: string): boolean {
  return permissionsPermit(perms, `journal:${profile}`, "read");
}

export function canReadAnyJournal(perms: Permission[]): boolean {
  return perms.some((permission) => permission.action === "read" && permission.object.startsWith("journal:"));
}

export function canManageAccounting(perms: Permission[]): boolean {
  return canManage(perms, STRUCT_ACCOUNTING);
}

export const singleEntryBooks = ["single_entry_periods", "single_entry_cash_accounts", "single_entry_categories", "single_entry_postings", "single_entry_posting_lines", "single_entry_obligations", "single_entry_register_items", "single_entry_inventory_counts"] as const;

export function canReadSingleEntry(perms: Permission[], profile: string): boolean {
  return singleEntryBooks.every(table => permitsTable(perms, profile, table, "read"));
}

export function canOpenAccounting(perms: Permission[]): boolean {
  return canReadAnyJournal(perms) || perms.some(permission => {
    if (permission.action !== "read" || !permission.object.startsWith("data:")) return false;
    const profile = permission.object.slice(5).split("/")[0];
    return !!profile && canReadSingleEntry(perms, profile);
  });
}

export function canListInternalErrors(role: Role): boolean {
  return isAdminRole(role);
}

export function permitsTable(perms: Permission[], profile: string, table: string, action: string): boolean {
  return permissionsPermit(perms, `data:${profile}/${table}`, action);
}

export type TableCapabilities = {
  canRead: boolean;
  canInsert: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canArchive: boolean;
  canImport: boolean;
};

export function tableCapabilities(perms: Permission[], profile: string, table: string): TableCapabilities {
  const canUpdate = permitsTable(perms, profile, table, "update");
  return {
    canRead: permitsTable(perms, profile, table, "read"),
    canInsert: permitsTable(perms, profile, table, "insert"),
    canUpdate,
    canDelete: permitsTable(perms, profile, table, "delete"),
    canArchive: canUpdate,
    canImport: permitsTable(perms, profile, table, "import"),
  };
}

export function unauthorizedImportTables(perms: Permission[], profile: string, tables: readonly string[]): string[] {
  return [...new Set(tables)].filter((table) => !permitsTable(perms, profile, table, "import"));
}

export const ADMIN_ROUTES = new Set([
  "/admin",
  "/permissions",
  "/table-settings",
  "/table-settings/data-entry",
  "/profile-settings",
  "/create-table",
  "/logic",
  "/validation",
  "/exchange-rates",
  "/analytics",
  "/server",
  "/import",
  "/export",
]);

export function isAdminRoute(path: string): boolean {
  // match exact and prefix (e.g. /admin/workspace)
  for (const r of ADMIN_ROUTES) if (path === r || path.startsWith(r + "/")) return true;
  return false;
}
