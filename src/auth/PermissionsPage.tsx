import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/auth/store";
import { TEMPLATE_ACTIONS } from "@/auth/authz";
import SignInRequirementsSection from "@/auth/two_factor/SignInRequirementsSection";
import { PageLayout } from "@/shared/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { authApi } from "@/auth/api";
import { passwordReset, roleAssignment } from "./accountConfirmations";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { Button } from "@/shared/ui/button";
import { PendingLabel } from "@/shared/ui/pending-label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { TabsContent } from "@/shared/ui/tabs";
import { Badge } from "@/shared/ui/badge";
import { Hint } from "@/shared/ui/hint";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Toggle } from "@/shared/ui/toggle";
import {
  inspectablePermissionObjects,
  PERMISSION_ACTIONS,
  TABLE_ACTIONS,
  permissionObjectLabel,
  resolvePermissionExplanation,
  resolvePermissionSubjectRole,
  type PermissionAction,
  type PermissionSubject,
} from "@/auth/permissionExplain";
import { PageHeader } from "@/shared/layout/PageHeader";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { confirmRoleChange, permissionDraftSummary, refreshAssignments, type RoleAction } from "./permissionChanges";

const GRANT_ACTIONS = [...PERMISSION_ACTIONS, "deny_read"] as const;
const NO_PARENT = "__no_parent__";

const LEVELS = ["none", "view", "edit", "full"] as const;
type AccessLevel = typeof LEVELS[number];
type DefaultSource = "parent" | "default";
type GrantCell = { action: string; allowed: boolean; direct: boolean; inherited: boolean };
type GrantRow = {
  object: string; label: string; note?: string; wildcard: boolean; cells: GrantCell[];
  level: AccessLevel; default_level: AccessLevel; default_source: DefaultSource | null; max_level: AccessLevel; custom: boolean;
  export: boolean; import: boolean;
};
type GrantGroup = { title: string; global: boolean; rows: GrantRow[]; counts: Record<AccessLevel, number> };
type RowDraft = { level: AccessLevel; export: boolean; import: boolean };
type LoadState = "idle" | "loading" | "ready" | "error";

function permissionActionLabel(action: string) {
  const key = `permission-action-${action}`;
  return GRANT_ACTIONS.some((candidate) => candidate === action) ? tr(key) : action;
}

function roleKindLabel(kind: string) {
  if (kind === "data") return tr("roles-kind-data");
  if (kind === "structural") return tr("roles-kind-structural");
  return kind;
}

function grantGroupTitle(group: GrantGroup) {
  return group.global ? tr("grants-everything-title") : group.title;
}

function grantRowPresentation(row: GrantRow) {
  if (row.object.startsWith("diagnostics:internal-errors")) return { label: tr("nav-errors"), hint: <Hint id="diagnostics-restriction-help" /> };
  if (row.object === "data:*") return { label: tr("grants-label-all-tables"), hint: <Hint id="grants-note-all-tables" /> };
  if (row.object === "journal:*") return { label: tr("grants-label-all-journals"), note: tr("grants-note-all-journals") };
  if (row.object === "exchange-rates:*") return { label: tr("grants-label-all-rates"), hint: <Hint id="grants-note-all-rates" /> };
  if (row.wildcard && row.object.startsWith("data:")) return { label: tr("grants-label-all-tables"), hint: <Hint id="grants-note-profile-tables" /> };
  if (row.object.startsWith("journal:")) return { label: tr("grants-label-journal"), note: tr("grants-note-journal") };
  if (row.object.startsWith("exchange-rates:")) return { label: tr("grants-label-rates"), hint: <Hint id="grants-note-rates" /> };
  return { label: row.label, hint: <Hint id="grants-note-table" /> };
}

function catalogItems(payload: unknown, key: string): any[] | null {
  if (Array.isArray(payload)) return payload;
  if (typeof payload !== "object" || payload === null) return null;
  const items = (payload as Record<string, unknown>)[key];
  return Array.isArray(items) ? items : null;
}

function permissionSubjectFromValue(value: string): PermissionSubject | null {
  const separator = value.indexOf(":");
  if (separator < 0) return null;
  const kind = value.slice(0, separator);
  const name = value.slice(separator + 1);
  if (kind === "role" && name) return { kind, name };
  if (kind === "user" && name) return { kind, username: name };
  return null;
}

function rowBase(row: GrantRow): RowDraft {
  return { level: row.level, export: row.export, import: row.import };
}

function GrantRowView({ row, parent, draft, busy, onStage, onCell }: {
  row: GrantRow;
  parent: string;
  draft: RowDraft | undefined;
  busy: boolean;
  onStage: (row: GrantRow, patch: Partial<RowDraft>) => void;
  onCell?: (object: string, action: string) => void;
}) {
  if (row.object.startsWith("templates:")) return (
    <div className="flex flex-wrap items-center gap-2 px-3 py-2">
      <div className="min-w-0 flex-1 basis-48">
        <div className="text-sm font-medium">{tr("profile-templates-title")}</div>
        <p className="text-xs text-muted-foreground">{tr("profile-templates-grants")}</p>
      </div>
      {row.cells.map(cell => <Cell key={cell.action} cell={cell} disabled={busy || !onCell}
        onToggle={() => onCell?.(row.object, cell.action)} />)}
    </div>
  );
  const presentation = grantRowPresentation(row);
  const state = draft ?? rowBase(row);
  const defaultRank = LEVELS.indexOf(row.default_level);
  const maxRank = LEVELS.indexOf(row.max_level);
  const showCustom = row.custom && !draft;
  const denyCell = LEVELS.indexOf(row.max_level) === 0 ? row.cells.find((cell) => cell.action === "deny_read" && cell.allowed) : undefined;
  const followsDefault = !draft && !row.custom && row.level === row.default_level;
  const source = row.default_source === null ? ""
    : !followsDefault && row.default_level !== "none" ? tr("grants-overrides-default", { level: tr(`grants-level-${row.default_level}`) })
    : row.default_source === "parent" ? tr("grants-from-parent", { role: parent })
    : tr("grants-from-default");
  return (
    <div className="grid gap-2 px-3 py-2 sm:grid-cols-[minmax(140px,1fr)_auto_minmax(120px,200px)] sm:items-center">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 break-words text-sm font-medium">{presentation.label}{presentation.hint && <> {presentation.hint}</>}</div>
        {presentation.note && <div className="line-clamp-2 break-words text-xs text-muted-foreground" title={presentation.note}>{presentation.note}</div>}
      </div>
      {maxRank > 0 ? (
        <div role="group" aria-label={presentation.label} className="inline-flex w-fit overflow-hidden rounded-md border max-sm:flex max-sm:w-full">
          {LEVELS.map((level, rank) => {
            const unavailable = rank > maxRank;
            const pressed = !showCustom && state.level === level;
            const style = pressed
              ? (rank === defaultRank && defaultRank > 0 ? "bg-primary-surface text-primary-surface-foreground" : "bg-primary text-primary-foreground")
              : "bg-card text-muted-foreground hover:bg-muted";
            return (
              <button
                key={level}
                type="button"
                aria-pressed={pressed}
                disabled={busy || unavailable}
                title={unavailable ? tr("grants-cell-unavailable") : tr(`grants-level-${level}-help`)}
                onClick={() => onStage(row, { level })}
                className={`min-w-14 border-r px-3 py-1 text-xs last:border-r-0 disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-9 max-sm:min-w-0 max-sm:flex-1 max-sm:px-1 ${style}`}
              >
                {tr(`grants-level-${level}`)}
              </button>
            );
          })}
        </div>
      ) : <span />}
      <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        {showCustom && <Badge variant="outline">{tr("grants-custom")}</Badge>}
        {source && <span>{source}</span>}
        {maxRank > 0 && (["export", "import"] as const).map((action) => {
          const cell = row.cells.find((candidate) => candidate.action === action);
          if (!cell?.allowed) return null;
          return (
            <button
              key={action}
              type="button"
              aria-pressed={state[action]}
              disabled={busy}
              onClick={() => onStage(row, action === "export" ? { export: !state.export } : { import: !state.import })}
              className={`rounded-full border px-2 py-0.5 disabled:cursor-default ${state[action] ? "border-ring bg-primary-surface text-primary-surface-foreground" : "bg-card"}`}
            >
              {permissionActionLabel(action)}
            </button>
          );
        })}
        {denyCell && <Cell cell={denyCell} disabled={busy || !onCell} onToggle={() => onCell?.(row.object, "deny_read")} />}
      </div>
    </div>
  );
}

function Cell({ cell, disabled, onToggle }: { cell: GrantCell; disabled: boolean; onToggle: () => void }) {
  const bg = !cell.allowed ? "bg-muted text-muted-foreground"
    : cell.direct ? "bg-primary text-primary-foreground"
    : cell.inherited ? "bg-primary-surface text-primary-surface-foreground border border-ring"
    : "bg-card border";
  return (
    <Toggle
      variant="outline"
      size="sm"
      pressed={cell.direct}
      disabled={disabled || !cell.allowed || cell.inherited}
      onClick={onToggle}
      className={`h-auto min-h-8 min-w-12 whitespace-normal px-2 py-1 text-xs ${bg}`}
      title={cell.inherited ? tr("msg-inherited-cannot-toggle-here") : cell.allowed ? tr("msg-click-to-toggle") : tr("msg-not-grantable")}
    >
      {permissionActionLabel(cell.action)}
    </Toggle>
  );
}

export default function PermissionsPage() {
  type PermissionsTab = "roles" | "users" | "sign-in";
  const confirm = useConfirm();
  const session = useWorkspaceSession();
  const isSuperadmin = useAuth((state) => state.role === "superadmin");
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tab: PermissionsTab = requestedTab === "users" || (requestedTab === "sign-in" && isSuperadmin) ? requestedTab : "roles";
  function setTab(value: PermissionsTab) {
    setSearchParams((current) => { const next = new URLSearchParams(current); next.set("tab", value); return next; });
  }
  const [roles, setRoles] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [userRoleDrafts, setUserRoleDrafts] = useState<Record<string, string>>({});
  const [savingUsername, setSavingUsername] = useState("");
  const [revokingUsername, setRevokingUsername] = useState("");
  const [sessionNotice, setSessionNotice] = useState("");
  const [groups, setGroups] = useState<GrantGroup[]>([]);
  const [editableRoles, setEditableRoles] = useState<string[]>([]);
  const [editableUsernames, setEditableUsernames] = useState<string[]>([]);
  const [parentOptions, setParentOptions] = useState<string[]>([]);
  const [selectedGrantsRole, setSelectedGrantsRole] = useState("");
  const [grantsParent, setGrantsParent] = useState("");
  const [grantsStructural, setGrantsStructural] = useState(false);
  const [hasDirect, setHasDirect] = useState(false);
  const [draft, setDraft] = useState<Record<string, RowDraft>>({});
  const [tableQuery, setTableQuery] = useState("");
  const [savingGrants, setSavingGrants] = useState(false);
  const [newRole, setNewRole] = useState("");
  const [newParent, setNewParent] = useState(NO_PARENT);
  const [newAccess, setNewAccess] = useState("none");
  const [resetUser, setResetUser] = useState("");
  const [resetPw, setResetPw] = useState("");
  const [resetPw2, setResetPw2] = useState("");
  const [policyDirty, setPolicyDirty] = useState(false);
  const [error, setError] = useState("");
  const [catalogWarning, setCatalogWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const [canManageRoles, setCanManageRoles] = useState(true);
  const [canManageUsers, setCanManageUsers] = useState(true);
  const userBusy = busy || !!savingUsername;
  const guardUser = useGuardedAction(tab, users, editableRoles, editableUsernames, userRoleDrafts, resetUser, resetPw, resetPw2,
    userBusy, canManageUsers);
  const [permissionSubject, setPermissionSubject] = useState("");
  const [permissionPayload, setPermissionPayload] = useState<unknown>(null);
  const [permissionLoadState, setPermissionLoadState] = useState<LoadState>("idle");
  const [permissionObject, setPermissionObject] = useState("");
  const [permissionAction, setPermissionAction] = useState<PermissionAction>("read");
  const [permissionRefresh, setPermissionRefresh] = useState(0);
  const [grantsLoadState, setGrantsLoadState] = useState<LoadState>("idle");
  const [grantsLoadError, setGrantsLoadError] = useState("");
  const catalogRequest = useRef(0);
  const grantsRequest = useRef(0);
  const grantsRole = useRef("");
  const rolesCatalog = useRef<any[]>([]);
  const usersCatalog = useRef<any[]>([]);
  const permissionRequest = useRef(0);

  const parsedPermissionSubject = useMemo(() => permissionSubjectFromValue(permissionSubject), [permissionSubject]);
  const permissionRole = useMemo(
    () => resolvePermissionSubjectRole(parsedPermissionSubject, users),
    [parsedPermissionSubject, users],
  );
  const permissionObjects = useMemo(() => inspectablePermissionObjects(permissionPayload), [permissionPayload]);
  const actions: readonly PermissionAction[] = permissionObject.startsWith("templates:") ? TEMPLATE_ACTIONS : TABLE_ACTIONS;
  const inspectedAction = actions.includes(permissionAction) ? permissionAction : actions[0];
  const grantsBusy = busy || savingGrants || grantsLoadState === "loading";
  const selectedRole = roles.find((role: any) => role.name === selectedGrantsRole);
  const draftCount = Object.keys(draft).length;
  const canWriteDirectly = canManageRoles && !grantsBusy && grantsLoadState === "ready" && draftCount === 0;
  const canRemove = canManageRoles && !!selectedRole?.removable && !catalogWarning && !grantsBusy;
  const draftSummary = permissionDraftSummary({
    role: selectedGrantsRole, grants: draftCount,
    assignments: users.filter(u => (userRoleDrafts[u.username] ?? u.role) !== u.role).length,
    newRole: !!newRole || newParent !== NO_PARENT || newAccess !== "none",
    password: !!resetPw || !!resetPw2, policy: policyDirty,
  });
  const tabBusy = busy || savingGrants || !!savingUsername;
  const guard = useActionGuard(session, tab, roles, users, selectedGrantsRole, draft, userRoleDrafts, tabBusy, isSuperadmin,
    canManageUsers, canWriteDirectly, canRemove, hasDirect, newRole, newParent, newAccess, resetPw, resetPw2, policyDirty);
  const tableTotals = groups.reduce((sum, group) => {
    LEVELS.forEach((level) => { sum[level] += group.counts[level]; });
    return sum;
  }, { none: 0, view: 0, edit: 0, full: 0 } as Record<AccessLevel, number>);
  const permissionExplanation = useMemo(() => {
    if (permissionLoadState === "loading") {
      return { state: "unavailable" as const, label: tr("msg-unavailable-cannot-inspect"), explanation: tr("ui-loading-server-authoritative-permission-details") };
    }
    if (permissionLoadState === "error") {
      return { state: "unavailable" as const, label: tr("msg-unavailable-cannot-inspect"), explanation: tr("ui-the-server-did-not-expose-permission-details-for-this-s") };
    }
    return resolvePermissionExplanation(permissionPayload, permissionRole, permissionObject, inspectedAction);
  }, [inspectedAction, permissionLoadState, permissionObject, permissionPayload, permissionRole]);

  useEffect(() => {
    const subject = permissionSubjectFromValue(permissionSubject);
    const subjectStillExists = subject?.kind === "role"
      ? roles.some((role: any) => role.name === subject.name)
      : subject?.kind === "user"
        ? users.some((user: any) => user.username === subject.username)
        : false;
    if (subject && subjectStillExists) return;

    const nextSubject = roles[0]?.name
      ? `role:${roles[0].name}`
      : users[0]?.username
        ? `user:${users[0].username}`
        : "";
    if (nextSubject === permissionSubject) return;
    permissionRequest.current += 1;
    setPermissionPayload(null);
    setPermissionObject("");
    setPermissionLoadState("idle");
    setPermissionSubject(nextSubject);
  }, [permissionSubject, roles, users]);

  useEffect(() => {
    if (selectedGrantsRole) setPermissionSubject(`role:${selectedGrantsRole}`);
  }, [selectedGrantsRole]);

  useEffect(() => {
    const requestId = ++permissionRequest.current;
    let active = true;
    setPermissionPayload(null);
    setPermissionObject("");
    if (!permissionRole) {
      setPermissionLoadState("idle");
      return () => { active = false; };
    }
    setPermissionLoadState("loading");
    authApi.listGrants(permissionRole).then((payload: unknown) => {
      if (!active || requestId !== permissionRequest.current) return;
      setPermissionPayload(payload);
      setPermissionLoadState("ready");
    }).catch(() => {
      if (!active || requestId !== permissionRequest.current) return;
      setPermissionLoadState("error");
    });
    return () => { active = false; };
  }, [permissionRefresh, permissionRole, permissionSubject]);

  useEffect(() => {
    if (permissionObjects.some((item) => item.object === permissionObject)) return;
    setPermissionObject(permissionObjects[0]?.object ?? "");
  }, [permissionObject, permissionObjects]);

  function clearGrants() {
    setDraft({});
    setGroups([]);
    setGrantsParent("");
    setGrantsStructural(false);
    setHasDirect(false);
  }

  function discardDrafts() {
    setDraft({});
    setUserRoleDrafts(refreshAssignments([], usersCatalog.current, {}));
    setNewRole("");
    setNewParent(NO_PARENT);
    setNewAccess("none");
    setResetPw("");
    setResetPw2("");
  }

  useEffect(() => registerUnsavedDiscardHandler(discardDrafts), []);

  function confirmDiscard(description: string) {
    return confirm({
      title: tr("grants-discard-title"),
      description,
      confirmLabel: tr("common-discard"),
      destructive: true,
    });
  }

  function discardGrants() {
    return confirmDiscard(tr("permissions-drop-grants", { role: selectedGrantsRole, count: draftCount }));
  }

  function switchTab(value: PermissionsTab) {
    if (value === tab || tabBusy) return;
    void guard(async isCurrent => {
      if (draftSummary) {
        if (!await confirmDiscard(draftSummary) || !isCurrent()) return;
        discardDrafts();
      }
      setTab(value);
      if (value === "roles" || value === "users") await loadPermissions({ discardGrants: true });
    });
  }

  async function loadPermissions({ discardGrants = false } = {}) {
    const requestId = ++catalogRequest.current;
    const keepGrants = !discardGrants && draftCount > 0;
    if (!keepGrants) {
      grantsRequest.current += 1;
      clearGrants();
      setGrantsLoadError("");
      setGrantsLoadState("loading");
    }
    setBusy(true); setError("");
    setCatalogWarning("");
    const [roleResult, userResult, authResult] = await Promise.allSettled([
      authApi.listRoles(),
      authApi.listUsers(),
      authApi.getAuthorization(),
    ]);
    if (requestId !== catalogRequest.current) return;

    const roleList = roleResult.status === "fulfilled" ? catalogItems(roleResult.value, "roles") : null;
    const userList = userResult.status === "fulfilled" ? catalogItems(userResult.value, "users") : null;
    const warnings: string[] = [];
    if (!roleList) warnings.push(tr("common-roles"));
    if (!userList) warnings.push(tr("common-users"));
    setCatalogWarning(warnings.length > 0
      ? tr("permissions-catalog-refresh-failed", { catalogues: warnings.join(tr("common-list-and")) })
      : "");

    if (roleList) {
      const usersForCounts = userList ?? usersCatalog.current;
      // derive editable from outranks – use server-provided editableRoles if available via groups endpoint fallback
      const mappedRoles = roleList.map((role: any) => {
        const userCount = usersForCounts.filter((x: any) => x.role === role.name).length;
        const builtIn = !!role.built_in;
        const editable = true; // server outranks not exposed via Tauri list_roles; treat as editable
        const removable = editable && !builtIn && userCount === 0;
        let reason = "";
        if (!editable) reason = tr("role-reason-outranks-you");
        else if (builtIn) reason = tr("role-reason-built-in");
        else if (userCount > 0) reason = tr("role-reason-still-assigned");
        return {
          ...role,
          users_text: userCount === 0 ? "—" : String(userCount),
          editable,
          removable,
          reason,
        };
      });
      rolesCatalog.current = mappedRoles;
      setRoles(mappedRoles);
      setEditableRoles(roleList.map((x: any) => x.name));
      setParentOptions(roleList.filter((x: any) => x.kind === "data").map((x: any) => x.name));
    }
    if (userList) {
      const mappedUsers = userList.map((x: any) => ({ ...x, editable: true }));
      const previous = usersCatalog.current;
      usersCatalog.current = mappedUsers;
      setUsers(mappedUsers);
      setUserRoleDrafts((drafts) => refreshAssignments(previous, mappedUsers, drafts));
      setEditableUsernames(userList.map((x: any) => x.username));
    }
    setPermissionRefresh((value) => value + 1);
    const auth: any = authResult.status === "fulfilled" ? authResult.value : null;
    if (auth?.permissions) {
      const has = (area: string) => auth.permissions.some((p: any) => p.object === area && p.action === "manage");
      setCanManageRoles(has("struct:role"));
      setCanManageUsers(has("struct:user"));
    }

    if (keepGrants) {
      setBusy(false);
      return;
    }
    let nextRole = grantsRole.current;
    let rolesForGrant = rolesCatalog.current;
    if (roleList) {
      rolesForGrant = rolesCatalog.current;
      nextRole = roleList.some((role: any) => role.name === grantsRole.current)
        ? grantsRole.current
        : roleList[0]?.name ?? "";
      grantsRole.current = nextRole;
      setSelectedGrantsRole(nextRole);
    }
    if (nextRole) void loadGrants(nextRole, rolesForGrant);
    else setGrantsLoadState("idle");
    setBusy(false);
  }

  function loadGrants(role: string, roleCatalog = roles) {
    grantsRequest.current += 1;
    grantsRole.current = role;
    setSelectedGrantsRole(role);
    clearGrants();
    setGrantsLoadError("");
    if (!role) {
      setGrantsLoadState("idle");
      return;
    }
    setGrantsLoadState("loading");
    void fetchGrants(role, roleCatalog);
  }

  async function fetchGrants(role: string, roleCatalog: any[]) {
    const requestId = grantsRequest.current;
    try {
      const res: any = await authApi.listGrants(role);
      if (requestId !== grantsRequest.current) return;
      setDraft({});
      setGroups(res.groups ?? []);
      setGrantsParent(res.grant_parent ?? "");
      setHasDirect(!!res.has_direct);
      // detect structural
      const r = roleCatalog.find((x) => x.name === role);
      setGrantsStructural(r?.kind === "structural");
      setGrantsLoadState("ready");
      setError("");
      setPermissionRefresh((value) => value + 1);
    } catch (e: any) {
      if (requestId !== grantsRequest.current) return;
      clearGrants();
      setGrantsLoadError(translateError(e));
      setGrantsLoadState("error");
    }
  }

  async function updateGrants(write: () => Promise<unknown>, kind: "shortcut" | "changes" | "single" = "single") {
    const requestId = ++grantsRequest.current;
    setSavingGrants(true);
    setError("");
    try {
      await write();
      if (requestId === grantsRequest.current) await fetchGrants(selectedGrantsRole, roles);
    } catch (error) {
      if (requestId !== grantsRequest.current) return;
      if (kind === "shortcut") await fetchGrants(selectedGrantsRole, roles);
      if (requestId !== grantsRequest.current) return;
      const detail = translateError(error);
      setError(kind === "single" ? detail : tr("permissions-partial-error", { role: selectedGrantsRole, detail }));
    } finally {
      setSavingGrants(false);
    }
  }

  function changeRole(action: RoleAction) {
    if (tab !== "roles" || !selectedRole) return;
    const role = selectedGrantsRole;
    void guard(async isCurrent => {
      if (!await confirmRoleChange(action, { role, draftCount, canWriteDirectly, hasDirect, canRemove }, confirm, isCurrent)) return;
      if (action !== "remove") {
        await updateGrants(() => authApi.applyGrantShortcut(role, action), "shortcut");
        return;
      }
      setBusy(true);
      setError("");
      try {
        await authApi.removeRole(role);
        await loadPermissions({ discardGrants: true });
      } catch (e) {
        setError(translateError(e));
        setBusy(false);
      }
    });
  }

  function selectRole(name: string) {
    if (busy || savingGrants || name === selectedGrantsRole) return;
    void guard(async isCurrent => {
      if (draftCount > 0 && !await discardGrants()) return;
      if (isCurrent()) loadGrants(name);
    });
  }

  function revertGrants() {
    void guard(async isCurrent => {
      if (draftCount && !grantsBusy && await discardGrants() && isCurrent()) setDraft({});
    });
  }

  function revertAssignment(username: string, role: string) {
    void guard(async isCurrent => {
      if (busy || savingUsername || userRoleDrafts[username] === role) return;
      if (!await confirmDiscard(tr("permissions-revert-user", { username, role })) || !isCurrent()) return;
      setUserRoleDrafts((drafts) => ({ ...drafts, [username]: role }));
    });
  }

  function stageRow(row: GrantRow, patch: Partial<RowDraft>) {
    const base = rowBase(row);
    const next = { ...(draft[row.object] ?? base), ...patch };
    const unchanged = !row.custom && next.level === base.level && next.export === base.export && next.import === base.import;
    setDraft((current) => {
      const { [row.object]: _removed, ...rest } = current;
      return unchanged ? rest : { ...rest, [row.object]: next };
    });
  }

  function saveGrantChanges() {
    return updateGrants(() => authApi.applyGrantChanges(
      selectedGrantsRole,
      Object.entries(draft).map(([object, change]) => ({ object, level: change.level, export: change.export, import: change.import })),
    ), "changes");
  }

  function toggleGrant(object: string, action: string) {
    return updateGrants(() => authApi.toggleGrantForRole(selectedGrantsRole, object, action));
  }

  async function createRole() {
    setBusy(true);
    try {
      await authApi.createRole(newRole, newParent === NO_PARENT ? "" : newParent, newAccess);
      if (!draftCount) grantsRole.current = newRole;
      setNewRole("");
      setNewParent(NO_PARENT);
      setNewAccess("none");
      await loadPermissions();
    } catch (e: any) {
      setError(translateError(e));
      setBusy(false);
    }
  }

  async function saveUserRole(username: string, currentRole: string | undefined) {
    const role = userRoleDrafts[username] ?? currentRole;
    if (tab !== "users" || userBusy || !canManageUsers || !username?.trim() || !role?.trim() || role === currentRole
      || !editableRoles.includes(role) || !users.some(user => user.editable && user.username === username && user.role === currentRole)) return;
    await guardUser(roleAssignment(username, currentRole, role), async () => {
      setSavingUsername(username);
      setError("");
      try {
        await authApi.assignUserRole(username, role);
        setSessionNotice(username);
        await loadPermissions();
      } catch (e: any) {
        setError(translateError(e));
      } finally {
        setSavingUsername("");
      }
    });
  }

  async function revokeUserSessions(username: string) {
    if (!await confirm({
      title: tr("users-confirm"),
      description: tr("users-confirm-revoke-sessions", { username }),
      destructive: true,
    })) return;
    setRevokingUsername(username);
    setSessionNotice("");
    setError("");
    try {
      await authApi.revokeUserSessions(username);
      setSessionNotice(username);
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setRevokingUsername("");
    }
  }

  async function resetUserPassword() {
    if (tab !== "users" || userBusy || !canManageUsers || !resetUser.trim() || !editableUsernames.includes(resetUser) || !resetPw || !resetPw2) return;
    if (resetPw !== resetPw2) return setError(tr("msg-passwords-do-not-match"));
    await guardUser(passwordReset(resetUser), async () => {
      setBusy(true);
      setError("");
      try {
        await authApi.resetUserPassword(resetUser, resetPw, resetPw2);
        setResetPw("");
        setResetPw2("");
        setSessionNotice(resetUser);
      } catch (e: any) {
        setError(translateError(e));
      } finally {
        setBusy(false);
      }
    });
  }

  useEffect(() => { loadPermissions(); }, []);

  return (
    <PageLayout data-dirty={!!draftSummary} data-unsaved-description={draftSummary || undefined}>
      <PageHeader title={tr("nav-permissions")} />
      {error && (<ErrorAlert>{error}</ErrorAlert>
      )}
      {catalogWarning && (<FeedbackAlert tone="info">{catalogWarning}</FeedbackAlert>
      )}

      <SectionSwitcher
        value={tab}
        onSwitch={switchTab}
        label={tr("nav-permissions")}
        sections={[
          { value: "roles", label: tr("perm-tab-roles"), hidden: !canManageRoles, disabled: tabBusy },
          { value: "users", label: tr("users-heading"), hidden: !canManageUsers, disabled: tabBusy },
          { value: "sign-in", label: tr("perm-sign-in-requirements"), hidden: !isSuperadmin, disabled: tabBusy },
        ]}
      >

        {isSuperadmin && <TabsContent value="sign-in"><SignInRequirementsSection onDirtyChange={setPolicyDirty} /></TabsContent>}

        <TabsContent value="roles" className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-base">
                {tr("gui-check-access")}
                <Hint id="gui-read-only-preview-from-server-authoritative-effective-g" />
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="layout-cards grid gap-2">
                <div className="min-w-0 space-y-1">
                  <label htmlFor="permission-subject" className="text-xs font-medium text-muted-foreground">
                    {tr("gui-subject")}
                  </label>
                  <Select value={permissionSubject} onValueChange={setPermissionSubject}>
                    <SelectTrigger
                      id="permission-subject"
                      className="w-full"
                      aria-label={tr("gui-permission-subject")}
                    >
                      <SelectValue placeholder={tr("gui-role-or-user")} />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((role: any) => (
                        <SelectItem key={`role:${role.name}`} value={`role:${role.name}`}>
                          {tr("msg-role")}
                          {role.name}
                        </SelectItem>
                      ))}
                      {users.map((user: any) => (
                        <SelectItem key={`user:${user.username}`} value={`user:${user.username}`}>
                          {tr("msg-user")}
                          {user.username}
                          {" → "}
                          {user.role || tr("msg-no-role")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor="permission-object" className="text-xs font-medium text-muted-foreground">
                    {tr("gui-object-or-table")}
                  </label>
                  <Select
                    value={permissionObject}
                    onValueChange={setPermissionObject}
                    disabled={permissionLoadState !== "ready" || permissionObjects.length === 0}
                  >
                    <SelectTrigger
                      id="permission-object"
                      className="w-full"
                      aria-label={tr("gui-permission-object")}
                    >
                      <SelectValue
                        placeholder={permissionLoadState === "loading"
                          ? tr("msg-loading-objects")
                          : permissionObjects.length === 0
                            ? tr("msg-no-inspectable-objects")
                            : tr("msg-object-or-table")}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {permissionObjects.map((item) => {
                        return (
                          <SelectItem key={item.object} value={item.object}>
                            {permissionObjectLabel(item)}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor="permission-action" className="text-xs font-medium text-muted-foreground">
                    {tr("gui-action")}
                  </label>
                  <Select
                    value={inspectedAction}
                    onValueChange={(value) => setPermissionAction(value as PermissionAction)}
                  >
                    <SelectTrigger
                      id="permission-action"
                      className="w-full"
                      aria-label={tr("gui-permission-action")}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {actions.map((action) => (
                        <SelectItem key={action} value={action}>{permissionActionLabel(action)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div
                aria-live="polite"
                className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                  permissionExplanation.state === "direct" ? "border-success-text bg-success-surface text-success-surface-foreground"
                    : permissionExplanation.state === "inherited" ? "border-ring bg-primary-surface text-primary-surface-foreground"
                    : permissionExplanation.state === "denied" ? "border-destructive-text bg-destructive-surface text-destructive-surface-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <Badge variant={permissionExplanation.state === "denied" ? "destructive" : permissionExplanation.state === "unavailable" ? "secondary" : "default"}>
                  {permissionExplanation.label}
                </Badge>
                {permissionExplanation.explanation && <span>{permissionExplanation.explanation}</span>}
              </div>
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{tr("perm-tab-roles")}</CardTitle>
                  <CardDescription>{roles.length} {tr("msg-role-s")}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-1">
                  {roles.map((r: any) => (
                    <button
                      key={r.name}
                      type="button"
                      aria-current={r.name === selectedGrantsRole}
                      disabled={busy || savingGrants}
                      onClick={() => void selectRole(r.name)}
                      className={`flex flex-col gap-0.5 rounded-md px-3 py-2 text-left text-sm hover:bg-muted ${r.name === selectedGrantsRole ? "bg-primary-surface text-primary-surface-foreground" : ""}`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 break-all font-medium">{r.name}</span>
                        {r.users_text && r.users_text !== "—" && (
                          <span className="ml-auto rounded-full bg-muted px-2 text-xs text-muted-foreground" title={tr("gui-held-by")}>
                            {r.users_text}
                          </span>
                        )}
                      </span>
                      {r.parent && (
                        <span className="text-xs text-muted-foreground">{tr("msg-inherits")} {r.parent}</span>
                      )}
                    </button>
                  ))}
                  {roles.length === 0 && (
                    <p className="px-3 py-2 text-sm text-muted-foreground">{tr("gui-no-roles")}</p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{tr("roles-create-button")}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <Input
                    value={newRole}
                    disabled={busy}
                    onChange={(e) => setNewRole(e.target.value)}
                    placeholder={tr("gui-role-name")}
                    className="w-full"
                  />
                  <Select value={newParent} disabled={busy} onValueChange={setNewParent}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PARENT}>{tr("ui-no-inheritance")}</SelectItem>
                      {parentOptions.map((p) => (
                        <SelectItem key={p} value={p}>{p}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={newAccess} disabled={busy} onValueChange={setNewAccess}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{tr("gui-no-access")}</SelectItem>
                      <SelectItem value="read">{tr("gui-read-only")}</SelectItem>
                      <SelectItem value="full">{tr("grants-full-access")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    disabled={busy || savingGrants || !newRole}
                    onClick={createRole}
                  >
                    {busy ? tr("msg-working") : tr("msg-create-role")}
                  </Button>
                </CardContent>
              </Card>

            </div>

            <div className="min-w-0 space-y-4">
              {!selectedRole && grantsLoadState !== "loading" && (
                <FeedbackAlert tone="info">{tr("gui-no-role-is-available-for-grant-inspection")}</FeedbackAlert>
              )}
              {selectedRole && (
                <Card aria-busy={grantsBusy}>
                  <CardHeader className="space-y-1 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="break-all">{selectedRole.name}</CardTitle>
                      <Badge variant="secondary">{roleKindLabel(selectedRole.kind)}</Badge>
                      {selectedRole.built_in && <Badge variant="secondary">{tr("gui-built-in")}</Badge>}
                      <span className="text-sm text-muted-foreground">
                        {selectedRole.parent ? `${tr("msg-inherits")} ${selectedRole.parent}` : tr("grants-inherits-nothing")}
                      </span>
                      <div className="ml-auto flex items-center gap-2 max-sm:w-full max-sm:flex-wrap">
                        <span className={`text-sm max-sm:mr-auto ${draftCount > 0 ? "font-medium" : "text-muted-foreground"}`}>
                          {draftCount > 0 ? tr("grants-unsaved", { count: draftCount }) : tr("grants-no-changes")}
                        </span>
                        <Button variant="outline" size="sm" disabled={grantsBusy || draftCount === 0} onClick={revertGrants}>
                          {tr("common-revert")}
                        </Button>
                        <Button size="sm" disabled={grantsBusy || draftCount === 0} onClick={() => void saveGrantChanges()}>
                          <PendingLabel pending={savingGrants} label={tr("common-save")} pendingLabel={tr("msg-working")} />
                        </Button>
                      </div>
                    </div>
                    {grantsLoadState === "ready" && (
                      <p className="text-sm text-muted-foreground">{tr("grants-summary", tableTotals)}</p>
                    )}
                    {grantsStructural && (
                      <p className="text-xs text-warning-text">
                        {tr("gui-structural-role-read-is-the-only-thing-it-may-ever-hold")}
                      </p>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={tableQuery}
                        onChange={(e) => setTableQuery(e.target.value)}
                        placeholder={tr("grants-find-table")}
                        aria-label={tr("grants-find-table")}
                        className="w-full min-w-0 sm:max-w-xs sm:flex-1"
                      />
                      <Button variant="outline" size="sm" disabled={!canWriteDirectly} onClick={() => changeRole("read-everything")}>
                        {tr("roles-access-read")}
                      </Button>
                      <Button variant="outline" size="sm" disabled={!canWriteDirectly} onClick={() => changeRole("full-everything")}>
                        {tr("grants-full-access")}
                      </Button>
                      <Button variant="ghost" size="sm" disabled={!canWriteDirectly || !hasDirect} onClick={() => changeRole("start-over")}>
                        {tr("gui-start-over")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto text-destructive-text"
                        disabled={!canRemove}
                        title={selectedRole.reason || undefined}
                        onClick={() => changeRole("remove")}
                      >
                        {tr("common-remove")}
                      </Button>
                    </div>

                    {grantsLoadState === "loading" && (
                      <FeedbackAlert tone="info">
                        {tr("msg-loading-the-grant-matrix-for")}
                        {selectedGrantsRole}
                        …
                      </FeedbackAlert>
                    )}
                    {grantsLoadState === "error" && (
                      <ErrorAlert>
                        {tr("msg-could-not-load-the-grant-matrix")}
                        {": "}
                        {grantsLoadError}
                      </ErrorAlert>
                    )}

                    {grantsLoadState === "ready" && groups.map((group) => {
                      const query = tableQuery.trim().toLowerCase();
                      const wildcardRows = group.rows.filter((row) => row.wildcard);
                      const tableRows = group.rows.filter((row) => !row.wildcard && (!query || row.label.toLowerCase().includes(query)));
                      if (query && tableRows.length === 0) return null;
                      const total = LEVELS.reduce((sum, level) => sum + group.counts[level], 0);
                      return (
                        <details key={group.title} open className="group overflow-hidden rounded-md border">
                          <summary className="flex cursor-pointer select-text items-center gap-2 bg-muted px-3 py-2 font-medium">
                            <span className="inline-block text-xs text-muted-foreground transition-transform group-open:rotate-90">▸</span>
                            {grantGroupTitle(group)}
                            {total > 0 && (
                              <span className="ml-auto text-xs font-normal text-muted-foreground">
                                {tr("grants-group-count", { with: total - group.counts.none, total })}
                              </span>
                            )}
                          </summary>
                          <div className="divide-y border-t">
                            {[...wildcardRows, ...tableRows].map((row) => (
                              <GrantRowView
                                key={row.object}
                                row={row}
                                parent={selectedRole.parent ?? ""}
                                draft={draft[row.object]}
                                busy={grantsBusy}
                                onStage={stageRow}
                                onCell={canWriteDirectly ? toggleGrant : undefined}
                              />
                            ))}
                          </div>
                        </details>
                      );
                    })}
                    {grantsLoadState === "ready" && groups.length === 0 && (
                      <FeedbackAlert tone="info">
                        {tr("gui-no-grantable-objects-for-this-role-create-tables-first-")}
                      </FeedbackAlert>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="users" className="space-y-4">
          {sessionNotice && (<FeedbackAlert tone="info">{tr("users-sessions-revoked", { username: sessionNotice })}</FeedbackAlert>
          )}
          <Card>
            <CardContent className="pt-4">
              <Table className="max-sm:block max-sm:[&_tbody]:block max-sm:[&_td]:block max-sm:[&_td]:px-0 max-sm:[&_td]:py-1 max-sm:[&_td:empty]:hidden max-sm:[&_thead]:hidden max-sm:[&_tr]:block max-sm:[&_tr]:py-2">
                <TableHeader>
                  <TableRow>
                    <TableHead>{tr("users-th-user")}</TableHead>
                    <TableHead>{tr("roles-th-role")}</TableHead>
                    <TableHead>{tr("users-sessions")}</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u: any) => (
                    <TableRow key={u.username}>
                      <TableCell className="break-all whitespace-normal">
                        <div className="font-medium">{u.username}</div>
                        <div className="break-words text-xs text-muted-foreground">{u.email}</div>
                      </TableCell>
                      <TableCell>
                        <div className="mb-1 text-xs font-medium text-muted-foreground sm:hidden">{tr("roles-th-role")}</div>
                        <div className="flex min-w-0 flex-wrap gap-2 sm:items-center">
                          <Select
                            value={userRoleDrafts[u.username] ?? u.role}
                            onValueChange={(role) => setUserRoleDrafts((drafts) => ({ ...drafts, [u.username]: role }))}
                            disabled={!u.editable || userBusy}
                          >
                            <SelectTrigger className="w-full min-w-0 sm:w-[200px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {editableRoles.map((r) => (
                                <SelectItem key={r} value={r}>{r}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <span
                            className={`hidden w-32 min-w-0 truncate text-xs text-muted-foreground sm:inline ${(userRoleDrafts[u.username] ?? u.role) === u.role ? "invisible" : ""}`}
                            title={tr("permissions-previous-role", { role: u.role || tr("msg-no-role") })}
                            aria-hidden={(userRoleDrafts[u.username] ?? u.role) === u.role}
                          >
                            {tr("permissions-previous-role", { role: u.role || tr("msg-no-role") })}
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className={(userRoleDrafts[u.username] ?? u.role) === u.role ? "invisible pointer-events-none" : ""}
                              aria-hidden={(userRoleDrafts[u.username] ?? u.role) === u.role}
                              tabIndex={(userRoleDrafts[u.username] ?? u.role) === u.role ? -1 : 0}
                              disabled={!u.editable || busy || !!savingUsername}
                              onClick={() => revertAssignment(u.username, u.role)}
                            >
                              {tr("common-revert")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={!u.editable || userBusy || (userRoleDrafts[u.username] ?? u.role) === u.role}
                              onClick={() => saveUserRole(u.username, u.role)}
                            >
                              {savingUsername === u.username ? tr("msg-working") : tr("common-save")}
                            </Button>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="mb-1 text-xs font-medium text-muted-foreground sm:hidden">{tr("users-sessions")}</div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!u.editable || busy || !!revokingUsername}
                          onClick={() => revokeUserSessions(u.username)}
                        >
                          {revokingUsername === u.username ? tr("msg-working") : tr("users-force-sign-out")}
                        </Button>
                      </TableCell>
                      <TableCell className="break-words whitespace-normal text-xs text-muted-foreground">
                        {!u.editable ? tr("msg-you-do-not-outrank-this-user") : ""}
                      </TableCell>
                    </TableRow>
                  ))}
                  {users.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground">
                        {tr("gui-no-users")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{tr("users-th-reset")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Select value={resetUser} onValueChange={setResetUser} disabled={userBusy}>
                <SelectTrigger className="w-full sm:w-[200px]">
                  <SelectValue placeholder={tr("users-th-user")} />
                </SelectTrigger>
                <SelectContent>
                  {editableUsernames.map((u) => (
                    <SelectItem key={u} value={u}>{u}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="password"
                value={resetPw}
                disabled={userBusy}
                onChange={(e) => setResetPw(e.target.value)}
                placeholder={tr("field-new-password")}
                className="w-full sm:max-w-xs"
              />
              <Input
                type="password"
                value={resetPw2}
                disabled={userBusy}
                onChange={(e) => setResetPw2(e.target.value)}
                placeholder={tr("register-confirm-password")}
                className="w-full sm:max-w-xs"
              />
              <Button
                disabled={userBusy || !editableUsernames.includes(resetUser) || !resetUser.trim() || !resetPw || !resetPw2}
                onClick={resetUserPassword}
              >
                {busy ? tr("msg-working") : tr("msg-reset")}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

      </SectionSwitcher>
    </PageLayout>
  );
}
