import { translate as tr } from "@/i18n";
export const PERMISSION_ACTIONS = ["read", "insert", "update", "delete", "export", "import"] as const;

export type PermissionAction = typeof PERMISSION_ACTIONS[number];
export const RoleKind = { Structural: 1, Data: 2 } as const;
export const GrantableObjectKind = {
  AllData: 1, AllJournals: 2, AllExchangeRates: 3, Diagnostics: 4, Profile: 5, Journal: 6, ExchangeRates: 7, Templates: 8, Table: 9,
} as const;
export type PermissionExplanationState = "direct" | "inherited" | "denied" | "unavailable";

type Permission = { object: string; action: string };
export type InspectablePermissionObject = {
  object: string;
  profile_name?: string;
  table_name?: string;
  kind?: number;
  allowed_actions: string[];
};

export type PermissionGrantPayload = {
  permissions: Permission[];
  effective: Permission[];
  objects: InspectablePermissionObject[];
};

export type PermissionExplanation = {
  state: PermissionExplanationState;
  label: string;
  explanation: string;
  matchedObject?: string;
};

export type PermissionSubject =
  | { kind: "role"; name: string }
  | { kind: "user"; username: string };

function unavailable(explanation: string, label = tr("msg-unavailable-cannot-inspect")): PermissionExplanation {
  return { state: "unavailable", label, explanation };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isObjectPattern(value: string): boolean {
  const firstStar = value.indexOf("*");
  return value.length > 0 && (firstStar === -1 || (firstStar === value.length - 1 && value.lastIndexOf("*") === firstStar));
}

function isPermission(value: unknown): value is Permission {
  if (!isRecord(value) || typeof value.object !== "string" || typeof value.action !== "string") return false;
  return isObjectPattern(value.object);
}

function permissionMatch(permissions: Permission[], object: string, action: string): Permission | undefined {
  const matches = permissions.filter((permission) => {
    if (permission.action !== action) return false;
    if (!permission.object.endsWith("*")) return permission.object === object;
    return object.startsWith(permission.object.slice(0, -1));
  });
  return matches.find((permission) => permission.object === object) ?? matches[0];
}

export function inspectablePermissionObjects(payload: unknown): InspectablePermissionObject[] {
  if (!isRecord(payload) || !Array.isArray(payload.objects)) return [];
  if (!payload.objects.every((item) => isRecord(item)
    && typeof item.object === "string"
    && isObjectPattern(item.object)
    && Array.isArray(item.allowed_actions)
    && item.allowed_actions.every((action) => typeof action === "string"))) return [];
  return payload.objects as InspectablePermissionObject[];
}

export function permissionObjectLabel(item: InspectablePermissionObject): string {
  if (item.kind === GrantableObjectKind.AllData || item.object === "data:*") return tr("ui-all-data-tables");
  if (item.kind === GrantableObjectKind.AllJournals || item.object === "journal:*") return tr("grants-label-all-journals");
  if (item.kind === GrantableObjectKind.AllExchangeRates || item.object === "exchange-rates:*") return tr("grants-label-all-rates");
  if (item.kind === GrantableObjectKind.Profile && item.profile_name) return tr("ui-profile-all-tables", { profile: item.profile_name });
  if (item.kind === GrantableObjectKind.Journal && item.profile_name) return tr("ui-profile-journal", { profile: item.profile_name });
  if (item.kind === GrantableObjectKind.ExchangeRates && item.profile_name) return tr("ui-profile-exchange-rates", { profile: item.profile_name });
  if (item.kind === GrantableObjectKind.Table && item.profile_name && item.table_name) return tr("ui-profile-table", { profile: item.profile_name, table: item.table_name });
  return item.object;
}

export function resolvePermissionExplanation(
  payload: unknown,
  role: string | null,
  object: string,
  action: string,
): PermissionExplanation {
  if (!role) return unavailable(tr("permission-choose-subject"));
  if (!action) return unavailable(tr("permission-choose-action"));
  if (!(PERMISSION_ACTIONS as readonly string[]).includes(action)) {
    return unavailable("", tr("permission-unsupported-action"));
  }
  if (!isRecord(payload)
    || payload.role !== role
    || !Array.isArray(payload.permissions)
    || !Array.isArray(payload.effective)
    || !payload.permissions.every(isPermission)
    || !payload.effective.every(isPermission)) {
    return unavailable(tr("permission-incomplete-details"));
  }

  const objects = inspectablePermissionObjects(payload);
  if (objects.length === 0) {
    return unavailable("", tr("permission-no-objects"));
  }
  if (!object) return unavailable(tr("permission-choose-object"));
  const selectedObject = objects.find((item) => item.object === object);
  if (!selectedObject) return unavailable(tr("permission-object-unavailable"));

  const direct = permissionMatch(payload.permissions as Permission[], object, action);
  if (direct) {
    return {
      state: "direct",
      label: tr("dynamic-allowed-directly-by-this-role"),
      explanation: tr("ui-allowed-directly-by-this-role-through-object", { object: direct.object }),
      matchedObject: direct.object,
    };
  }

  const effective = permissionMatch(payload.effective as Permission[], object, action);
  if (effective) {
    return {
      state: "inherited",
      label: tr("dynamic-allowed-through-inherited-role"),
      explanation: tr("ui-allowed-through-an-inherited-effective-grant-matching-o", { object: effective.object }),
      matchedObject: effective.object,
    };
  }

  return {
    state: "denied",
    label: tr("dynamic-denied-no-effective-grant"),
    explanation: "",
  };
}

export function resolvePermissionSubjectRole(
  subject: PermissionSubject | null,
  users: unknown,
): string | null {
  if (!subject) return null;
  if (subject.kind === "role") return subject.name.trim() || null;
  if (!Array.isArray(users)) return null;
  const user = users.find((item) => isRecord(item) && item.username === subject.username);
  return user && typeof user.role === "string" && user.role.trim() ? user.role : null;
}
