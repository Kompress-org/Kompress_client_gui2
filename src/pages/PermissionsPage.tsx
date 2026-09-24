import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/stores/app";
import SignInRequirementsSection from "@/features/two_factor/SignInRequirementsSection";
import { PageLayout } from "@/components/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import {
  inspectablePermissionObjects,
  permissionObjectLabel,
  resolvePermissionExplanation,
  resolvePermissionSubjectRole,
  type PermissionAction,
  type PermissionSubject,
} from "@/lib/forms/permissionExplain";
import { uiText } from "@/lib/uiText";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { useConfirm } from "@/components/layout/ConfirmDialogProvider";

const ACTIONS = ["read", "insert", "update", "delete", "export", "import"] as const;
const GRANT_ACTIONS = [...ACTIONS, "deny_read"] as const;
const NO_PARENT = "__no_parent__";

type GrantCell = { action: string; allowed: boolean; direct: boolean; inherited: boolean };
type GrantRow = { object: string; label: string; note?: string; wildcard: boolean; cells: GrantCell[] };
type GrantGroup = { title: string; global: boolean; rows: GrantRow[] };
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
  if (row.object.startsWith("diagnostics:internal-errors")) return { label: tr("nav-errors"), note: tr("diagnostics-restriction-help") };
  if (row.object === "data:*") return { label: tr("grants-label-all-tables"), note: tr("grants-note-all-tables") };
  if (row.object === "journal:*") return { label: tr("grants-label-all-journals"), note: tr("grants-note-all-journals") };
  if (row.object === "exchange-rates:*") return { label: tr("grants-label-all-rates"), note: tr("grants-note-all-rates") };
  if (row.wildcard && row.object.startsWith("data:")) return { label: tr("grants-label-all-tables"), note: tr("grants-note-profile-tables") };
  if (row.object.startsWith("journal:")) return { label: tr("grants-label-journal"), note: tr("grants-note-journal") };
  if (row.object.startsWith("exchange-rates:")) return { label: tr("grants-label-rates"), note: tr("grants-note-rates") };
  return { label: row.label, note: tr("grants-note-table") };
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

function Cell({ cell, onToggle }: { cell: GrantCell; onToggle: () => void }) {
  const bg = !cell.allowed ? "bg-muted text-muted-foreground opacity-60"
    : cell.direct ? "bg-primary text-primary-foreground"
    : cell.inherited ? "bg-primary-surface text-primary-surface-foreground border border-primary"
    : "bg-card border";
  return (
    <Toggle
      variant="outline"
      size="sm"
      pressed={cell.direct}
      disabled={!cell.allowed || cell.inherited}
      onClick={onToggle}
      className={`h-auto min-h-8 min-w-12 whitespace-normal px-2 py-1 text-xs ${bg}`}
      title={cell.inherited ? tr("msg-inherited-cannot-toggle-here") : cell.allowed ? tr("msg-click-to-toggle") : tr("msg-not-grantable")}
    >
      {permissionActionLabel(cell.action)}
    </Toggle>
  );
}

export default function PermissionsPage() {
  type PermissionsTab = "roles" | "users" | "grants" | "sign-in";
  const confirm = useConfirm();
  const isSuperadmin = useAuth((state) => state.role === "superadmin");
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const tab: PermissionsTab = requestedTab === "users" || requestedTab === "grants" || (requestedTab === "sign-in" && isSuperadmin) ? requestedTab : "roles";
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
  const [newRole, setNewRole] = useState("");
  const [newParent, setNewParent] = useState(NO_PARENT);
  const [newAccess, setNewAccess] = useState("none");
  const [resetUser, setResetUser] = useState("");
  const [resetPw, setResetPw] = useState("");
  const [resetPw2, setResetPw2] = useState("");
  const [error, setError] = useState("");
  const [catalogWarning, setCatalogWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const [canManageRoles, setCanManageRoles] = useState(true);
  const [canManageUsers, setCanManageUsers] = useState(true);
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
  const grantsBusy = busy || grantsLoadState === "loading";
  const permissionExplanation = useMemo(() => {
    if (permissionLoadState === "loading") {
      return { state: "unavailable" as const, label: tr("msg-unavailable-cannot-inspect"), explanation: tr("ui-loading-server-authoritative-permission-details") };
    }
    if (permissionLoadState === "error") {
      return { state: "unavailable" as const, label: tr("msg-unavailable-cannot-inspect"), explanation: tr("ui-the-server-did-not-expose-permission-details-for-this-s") };
    }
    return resolvePermissionExplanation(permissionPayload, permissionRole, permissionObject, permissionAction);
  }, [permissionAction, permissionLoadState, permissionObject, permissionPayload, permissionRole]);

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
    const requestId = ++permissionRequest.current;
    let active = true;
    setPermissionPayload(null);
    setPermissionObject("");
    if (!permissionRole) {
      setPermissionLoadState("idle");
      return () => { active = false; };
    }
    setPermissionLoadState("loading");
    api.listGrants(permissionRole).then((payload: unknown) => {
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

  async function loadPermissions() {
    const requestId = ++catalogRequest.current;
    grantsRequest.current += 1;
    setGroups([]);
    setGrantsParent("");
    setGrantsStructural(false);
    setHasDirect(false);
    setGrantsLoadError("");
    setGrantsLoadState("loading");
    setBusy(true); setError("");
    setCatalogWarning("");
    const [roleResult, userResult, authResult] = await Promise.allSettled([
      api.listRoles(),
      api.listUsers(),
      api.getAuthorization(),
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
      usersCatalog.current = mappedUsers;
      setUsers(mappedUsers);
      setUserRoleDrafts(Object.fromEntries(mappedUsers.map((user: any) => [user.username, user.role])));
      setEditableUsernames(userList.map((x: any) => x.username));
    }
    setPermissionRefresh((value) => value + 1);
    const auth: any = authResult.status === "fulfilled" ? authResult.value : null;
    if (auth?.permissions) {
      const has = (area: string) => auth.permissions.some((p: any) => p.object === area && p.action === "manage");
      setCanManageRoles(has("struct:role"));
      setCanManageUsers(has("struct:user"));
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

  async function loadGrants(role: string, roleCatalog = roles) {
    const requestId = ++grantsRequest.current;
    grantsRole.current = role;
    setSelectedGrantsRole(role);
    setGroups([]);
    setGrantsParent("");
    setGrantsStructural(false);
    setHasDirect(false);
    setGrantsLoadError("");
    if (!role) {
      setGrantsLoadState("idle");
      return;
    }
    setGrantsLoadState("loading");
    try {
      const res: any = await api.listGrants(role);
      if (requestId !== grantsRequest.current) return;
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
      setGrantsLoadError(translateError(e));
      setGrantsLoadState("error");
    }
  }

  function reloadSelectedGrants() {
    if (grantsRole.current) void loadGrants(grantsRole.current);
  }

  async function applyGrantShortcut(shortcut: string) {
    try {
      await api.applyGrantShortcut(selectedGrantsRole, shortcut);
      reloadSelectedGrants();
    } catch (error) {
      setError(translateError(error));
    }
  }

  async function toggleGrant(object: string, action: string) {
    try {
      await api.toggleGrantForRole(selectedGrantsRole, object, action);
      reloadSelectedGrants();
    } catch (error) {
      setError(translateError(error));
    }
  }

  async function createRole() {
    try {
      await api.createRole(newRole, newParent === NO_PARENT ? "" : newParent, newAccess);
      setNewRole("");
      loadPermissions();
      setTab("grants");
    } catch (e: any) {
      setError(translateError(e));
    }
  }

  async function removeRole(name: string) {
    try {
      await api.removeRole(name);
      loadPermissions();
    } catch (e: any) {
      setError(translateError(e));
    }
  }

  async function saveUserRole(username: string, currentRole: string) {
    const role = userRoleDrafts[username] ?? currentRole;
    if (role === currentRole) return;
    setSavingUsername(username);
    setError("");
    try {
      await api.assignUserRole(username, role);
      setSessionNotice(username);
      await loadPermissions();
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setSavingUsername("");
    }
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
      await api.revokeUserSessions(username);
      setSessionNotice(username);
    } catch (e: any) {
      setError(translateError(e));
    } finally {
      setRevokingUsername("");
    }
  }

  async function resetUserPassword() {
    try {
      await api.resetUserPassword(resetUser, resetPw, resetPw2);
      setResetPw("");
      setResetPw2("");
    } catch (e: any) {
      setError(translateError(e));
    }
  }

  useEffect(() => { loadPermissions(); }, []);

  return (
    <PageLayout>
      <PageHeader
        title={tr("nav-permissions")}
        description={tr("gui-roles-users-and-grants-server-is-authoritative-for-ever")}
      />
      {error && (<ErrorAlert>{error}</ErrorAlert>
      )}
      {catalogWarning && (<FeedbackAlert tone="info">{catalogWarning}</FeedbackAlert>
      )}

      <SectionSwitcher
        value={tab}
        onSwitch={(value) => {
          setTab(value);
          if (value === "grants" && selectedGrantsRole) loadGrants(selectedGrantsRole);
          if (value === "roles" || value === "users") loadPermissions();
        }}
        label={tr("nav-permissions")}
        sections={[
          { value: "roles", label: tr("perm-tab-roles"), hidden: !canManageRoles },
          { value: "users", label: tr("users-heading"), hidden: !canManageUsers },
          { value: "sign-in", label: tr("perm-sign-in-requirements"), hidden: !isSuperadmin },
          { value: "grants", label: tr("gui-grants"), hidden: !canManageRoles },
        ]}
      >

        {isSuperadmin && <TabsContent value="sign-in"><SignInRequirementsSection /></TabsContent>}

        <TabsContent value="roles" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{tr("roles-create-button")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Input
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                placeholder={tr("gui-role-name")}
                className="w-full sm:max-w-xs"
              />
              <Select value={newParent} onValueChange={setNewParent}>
                <SelectTrigger className="w-full sm:w-[220px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_PARENT}>{tr("ui-no-inheritance")}</SelectItem>
                  {parentOptions.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={newAccess} onValueChange={setNewAccess}>
                <SelectTrigger className="w-full sm:w-[160px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{tr("gui-no-access")}</SelectItem>
                  <SelectItem value="read">{tr("gui-read-only")}</SelectItem>
                  <SelectItem value="full">{tr("grants-full-access")}</SelectItem>
                </SelectContent>
              </Select>
              <Button
                disabled={busy || !newRole}
                onClick={createRole}
              >
                {busy ? tr("msg-working") : tr("msg-create-role")}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{tr("perm-tab-roles")}</CardTitle>
              <CardDescription>{roles.length} {tr("msg-role-s")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tr("roles-th-role")}</TableHead>
                    <TableHead>{tr("roles-th-kind")}</TableHead>
                    <TableHead>{tr("gui-held-by")}</TableHead>
                    <TableHead>{tr("import-th-status")}</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((r: any) => (
                    <TableRow key={r.name}>
                      <TableCell className="break-all font-semibold whitespace-normal">
                        {r.name}
                        {" "}
                        {r.built_in && (
                          <Badge variant="secondary" className="ml-2">{tr("gui-built-in")}</Badge>
                        )}
                        {" "}
                        {r.parent && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            {tr("msg-inherits")}
                            {r.parent}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="break-words text-muted-foreground whitespace-normal">
                        {roleKindLabel(r.kind)}
                      </TableCell>
                      <TableCell className="break-words whitespace-normal">
                        {r.users_text ?? r.usersText ?? "—"}
                      </TableCell>
                      <TableCell className="break-words text-warning-text text-xs whitespace-normal">
                        {r.reason ?? ""}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={!r.removable || busy}
                          onClick={() => removeRole(r.name)}
                        >
                          {tr("common-remove")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {roles.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground">
                        {tr("gui-no-roles")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="users" className="space-y-4">
          {sessionNotice && (<FeedbackAlert tone="info">{tr("users-sessions-revoked", { username: sessionNotice })}</FeedbackAlert>
          )}
          <Card>
            <CardContent className="pt-4">
              <Table>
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
                        <div className="flex min-w-0 flex-wrap gap-2 sm:items-center">
                          <Select
                            value={userRoleDrafts[u.username] ?? u.role}
                            onValueChange={(role) => setUserRoleDrafts((drafts) => ({ ...drafts, [u.username]: role }))}
                            disabled={!u.editable || busy || savingUsername === u.username}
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
                            title={tr("permissions-previous-role", { role: u.role })}
                            aria-hidden={(userRoleDrafts[u.username] ?? u.role) === u.role}
                          >
                            {tr("permissions-previous-role", { role: u.role })}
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
                              onClick={() => setUserRoleDrafts((drafts) => ({ ...drafts, [u.username]: u.role }))}
                            >
                              {tr("common-revert")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={!u.editable || busy || !!savingUsername || (userRoleDrafts[u.username] ?? u.role) === u.role}
                              onClick={() => saveUserRole(u.username, u.role)}
                            >
                              {savingUsername === u.username ? tr("msg-working") : tr("common-save")}
                            </Button>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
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
              <Select value={resetUser} onValueChange={setResetUser}>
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
                onChange={(e) => setResetPw(e.target.value)}
                placeholder={tr("field-new-password")}
                className="w-full sm:max-w-xs"
              />
              <Input
                type="password"
                value={resetPw2}
                onChange={(e) => setResetPw2(e.target.value)}
                placeholder={tr("register-confirm-password")}
                className="w-full sm:max-w-xs"
              />
              <Button
                disabled={busy || !resetUser}
                onClick={resetUserPassword}
              >
                {busy ? tr("msg-working") : tr("msg-reset")}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="grants" className="space-y-4">
          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="flex flex-wrap gap-2 sm:items-start">
                <Select value={selectedGrantsRole} onValueChange={(v) => void loadGrants(v)} disabled={busy}>
                  <SelectTrigger className="w-full sm:w-[220px]">
                    <SelectValue placeholder={tr("roles-th-role")} />
                  </SelectTrigger>
                  <SelectContent>
                    {editableRoles.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex flex-wrap gap-2 sm:ml-auto">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={grantsBusy || !selectedGrantsRole}
                    onClick={() => applyGrantShortcut("read-everything")}
                  >
                    {tr("roles-access-read")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={grantsBusy || !selectedGrantsRole}
                    onClick={() => applyGrantShortcut("full-everything")}
                  >
                    {tr("grants-full-access")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={grantsBusy || !hasDirect}
                    onClick={() => applyGrantShortcut("start-over")}
                  >
                    {tr("gui-start-over")}
                  </Button>
                </div>
              </div>
              {grantsStructural && (
                <p className="text-xs text-warning-text">
                  {tr("gui-structural-role-read-is-the-only-thing-it-may-ever-hold")}
                </p>
              )}
              {grantsParent && (
                <p className={uiText.hint}>
                  {tr("msg-inherits-every-grant-of")}
                  {grantsParent}
                  .
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{tr("gui-check-access")}</CardTitle>
              <CardDescription>
                {tr("gui-read-only-preview-from-server-authoritative-effective-g")}
              </CardDescription>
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
                    value={permissionAction}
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
                      {ACTIONS.map((action) => (
                        <SelectItem key={action} value={action}>{permissionActionLabel(action)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div
                aria-live="polite"
                className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                  permissionExplanation.state === "direct" ? "border-success/40 bg-success-surface text-success-surface-foreground"
                    : permissionExplanation.state === "inherited" ? "border-primary/40 bg-primary-surface text-primary-surface-foreground"
                    : permissionExplanation.state === "denied" ? "border-destructive/40 bg-destructive-surface text-destructive-surface-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                <Badge variant={permissionExplanation.state === "denied" ? "destructive" : permissionExplanation.state === "unavailable" ? "secondary" : "default"}>
                  {permissionExplanation.label}
                </Badge>
                <span>{permissionExplanation.explanation}</span>
              </div>
            </CardContent>
          </Card>

          {grantsLoadState === "loading" && (
            <FeedbackAlert tone="info">
                {tr("msg-loading-the-grant-matrix-for")}
                {selectedGrantsRole || tr("msg-the-current-role")}
                …
              </FeedbackAlert>
          )}
          {grantsLoadState === "error" && (
            <ErrorAlert>
                {tr("msg-could-not-load-the-grant-matrix")}
                {selectedGrantsRole ? tr("dynamic-for-selectedgrantsrole", { selectedGrantsRole: selectedGrantsRole }) : ""}
                {": "}
                {grantsLoadError}
              </ErrorAlert>
          )}
          {grantsLoadState === "idle" && !selectedGrantsRole && (<FeedbackAlert tone="info">{tr("gui-no-role-is-available-for-grant-inspection")}</FeedbackAlert>
          )}

          {grantsLoadState === "ready" && groups.map((group) => (
            <Card key={group.title}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-start gap-2 sm:items-center">
                  <CardTitle className="text-base">{grantGroupTitle(group)}</CardTitle>
                  {group.global && (
                    <Badge variant="secondary">{tr("gui-everything")}</Badge>
                  )}
                  <div className="flex flex-wrap gap-1 sm:ml-auto">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={grantsBusy || group.rows.filter((r) => r.wildcard).length === 0}
                      onClick={() => applyGrantShortcut(`group-read|${group.title}`)}
                    >
                      {tr("gui-read-only")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={grantsBusy || group.rows.filter((r) => r.wildcard).length === 0}
                      onClick={() => applyGrantShortcut(`group-full|${group.title}`)}
                    >
                      {tr("grants-full-access")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={grantsBusy || !group.rows.some((r) => r.cells.some((c) => c.direct))}
                      onClick={() => applyGrantShortcut(`group-clear|${group.title}`)}
                    >
                      {tr("grants-clear")}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <div className="min-w-[600px] space-y-2">
                    {/* column header row like web/tests: read insert update delete export import */}
                    <div className="flex gap-1 text-xs uppercase tracking-wider text-muted-foreground">
                      <span className="w-[150px] shrink-0" />
                      {GRANT_ACTIONS.map((a) => (
                        <span key={a} className="w-12 text-center">{permissionActionLabel(a)}</span>
                      ))}
                      <span className="ml-auto" />
                    </div>
                    {group.rows.map((row) => {
                      const presentation = grantRowPresentation(row);
                      return (
                        <div key={row.object} className="flex items-center gap-2">
                          <div className="w-[150px] shrink-0 break-words">
                            <div className="break-words text-sm font-medium">
                              {presentation.label}
                              {row.wildcard && (
                                <span className="ml-1 text-xs text-muted-foreground">*</span>
                              )}
                            </div>
                            <div className="break-words text-xs text-muted-foreground">
                              {presentation.note}
                            </div>
                          </div>
                          <div className="flex gap-1">
                            {GRANT_ACTIONS.map((action) => {
                              const cell = row.cells.find((c) => c.action === action);
                              if (!cell) return <span key={action} className="h-7 w-12" />;
                              return (
                                <Cell
                                  key={cell.action}
                                  cell={cell}
                                  onToggle={() => toggleGrant(row.object, cell.action)}
                                />
                              );
                            })}
                          </div>
                          <div className="ml-auto flex gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={grantsBusy}
                              onClick={() => applyGrantShortcut(`row-full|${row.object}`)}
                            >
                              {tr("grants-all")}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={grantsBusy || !row.cells.some((c) => c.direct)}
                              onClick={() => applyGrantShortcut(`row-clear|${row.object}`)}
                            >
                              {tr("grants-none")}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {grantsLoadState === "ready" && groups.length === 0 && selectedGrantsRole && (
            <FeedbackAlert tone="info">
                {tr("gui-no-grantable-objects-for-this-role-create-tables-first-")}
              </FeedbackAlert>
          )}
        </TabsContent>
      </SectionSwitcher>
    </PageLayout>
  );
}
