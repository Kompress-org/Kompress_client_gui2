import { translate as tr } from "@/i18n";
import type { ConfirmRequest } from "@/shared/utils/confirmService";

type UserRole = { username: string; role: string };

export function refreshAssignments(previous: UserRole[], users: UserRole[], drafts: Record<string, string>): Record<string, string> {
  const pending = new Map(previous
    .filter(({ username, role }) => Object.hasOwn(drafts, username) && drafts[username] !== role)
    .map(({ username }) => [username, drafts[username]] as const));
  return Object.fromEntries(users.map(({ username, role }) => [username, pending.get(username) ?? role]));
}

export function permissionDraftSummary(changes: {
  role: string; grants: number; assignments: number; newRole: boolean; password: boolean; policy: boolean;
}): string {
  return [
    changes.grants && tr("permissions-drop-grants", { role: changes.role, count: changes.grants }),
    changes.assignments && tr("permissions-drop-assignments", { count: changes.assignments }),
    changes.newRole && tr("permissions-drop-new-role"),
    changes.password && tr("permissions-drop-password"),
    changes.policy && tr("permissions-drop-policy"),
  ].filter(Boolean).join(" ");
}

const roleActions = {
  "read-everything": { labelKey: "roles-access-read", descriptionKey: "permissions-read-all" },
  "full-everything": { labelKey: "grants-full-access", descriptionKey: "permissions-full-all" },
  "start-over": { labelKey: "gui-start-over", descriptionKey: "permissions-start-over" },
  remove: { labelKey: "permissions-remove-role", descriptionKey: "permissions-remove-detail" },
};

export type RoleAction = keyof typeof roleActions;

export async function confirmRoleChange(
  action: RoleAction,
  target: { role: string; draftCount: number; canWriteDirectly: boolean; hasDirect: boolean; canRemove: boolean },
  confirm: (request: ConfirmRequest) => Promise<boolean>,
  isCurrent: () => boolean,
) {
  if (!target.role || !isCurrent()) return false;
  if (action === "remove") {
    if (!target.canRemove) return false;
  } else if (!target.canWriteDirectly || target.draftCount || (action === "start-over" && !target.hasDirect)) {
    return false;
  }
  const label = tr(roleActions[action].labelKey);
  const description = [
    tr(roleActions[action].descriptionKey),
    tr("permissions-all-scope"),
    target.draftCount ? tr("permissions-drop-grants", { role: target.role, count: target.draftCount }) : "",
  ].filter(Boolean).join(" ");
  return await confirm({
    title: tr("permissions-role-action", { role: target.role, action: label }),
    description,
    confirmLabel: label,
    destructive: true,
  }) && isCurrent();
}
