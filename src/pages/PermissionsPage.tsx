import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";

const ACTIONS = ["read", "insert", "update", "delete", "export", "import"] as const;

type GrantCell = { action: string; allowed: boolean; direct: boolean; inherited: boolean };
type GrantRow = { object: string; label: string; note: string; wildcard: boolean; cells: GrantCell[] };
type GrantGroup = { title: string; global: boolean; rows: GrantRow[] };

function Cell({ cell, onToggle }: { cell: GrantCell; onToggle: () => void }) {
  const bg = !cell.allowed ? "bg-muted text-muted-foreground opacity-60"
    : cell.direct ? "bg-primary text-primary-foreground"
    : cell.inherited ? "bg-primary/15 text-primary border border-primary"
    : "bg-card border";
  return (
    <Toggle
      variant="outline"
      size="sm"
      pressed={cell.direct}
      disabled={!cell.allowed || cell.inherited}
      onClick={onToggle}
      className={`h-7 w-12 text-xs ${bg}`}
      title={cell.inherited ? "inherited – cannot toggle here" : cell.allowed ? "click to toggle" : "not grantable"}
    >
      {cell.action}
    </Toggle>
  );
}

export default function PermissionsPage() {
  const [tab, setTab] = useState("roles");
  const [roles, setRoles] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [groups, setGroups] = useState<GrantGroup[]>([]);
  const [editableRoles, setEditableRoles] = useState<string[]>([]);
  const [editableUsernames, setEditableUsernames] = useState<string[]>([]);
  const [parentOptions, setParentOptions] = useState<string[]>(["(no inheritance)"]);
  const [selectedGrantsRole, setSelectedGrantsRole] = useState("");
  const [grantsParent, setGrantsParent] = useState("");
  const [grantsStructural, setGrantsStructural] = useState(false);
  const [hasDirect, setHasDirect] = useState(false);
  const [newRole, setNewRole] = useState("");
  const [newParent, setNewParent] = useState("(no inheritance)");
  const [newAccess, setNewAccess] = useState("No access");
  const [resetUser, setResetUser] = useState("");
  const [resetPw, setResetPw] = useState("");
  const [resetPw2, setResetPw2] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canManageRoles, setCanManageRoles] = useState(true);
  const [canManageUsers, setCanManageUsers] = useState(true);

  async function loadPermissions() {
    setBusy(true); setError("");
    try {
      const [r, u, auth] = await Promise.all([
        api.listRoles().catch(() => ({ roles: [] } as any)),
        api.listUsers().catch(() => ({ users: [] } as any)),
        api.getAuthorization().catch(() => null as any),
      ]);
      const roleList: any[] = r.roles ?? r ?? [];
      const userList: any[] = u.users ?? u ?? [];
      // derive editable from outranks – use server-provided editableRoles if available via groups endpoint fallback
      setRoles(roleList.map((role: any) => {
        const userCount = userList.filter((x: any) => x.role === role.name).length;
        const builtIn = !!role.built_in;
        const editable = true; // server outranks not exposed via Tauri list_roles; treat as editable
        const removable = editable && !builtIn && userCount === 0;
        let reason = "";
        if (!editable) reason = "outranks you";
        else if (builtIn) reason = "built-in";
        else if (userCount > 0) reason = "still assigned";
        return {
          ...role,
          users_text: userCount === 0 ? "—" : String(userCount),
          editable,
          removable,
          reason,
        };
      }));
      setUsers(userList.map((x: any) => ({ ...x, editable: true })));
      setEditableRoles(roleList.map((x: any) => x.name));
      setEditableUsernames(userList.map((x: any) => x.username));
      setParentOptions(["(no inheritance)", ...roleList.filter((x: any) => x.kind === "data").map((x: any) => x.name)]);
      if (auth?.permissions) {
        const has = (area: string) => auth.permissions.some((p: any) => p.object === area && p.action === "manage");
        setCanManageRoles(has("struct:role"));
        setCanManageUsers(has("struct:user"));
      }
      if (roleList[0] && !selectedGrantsRole) {
        setSelectedGrantsRole(roleList[0].name);
        loadGrants(roleList[0].name);
      }
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  async function loadGrants(role: string) {
    if (!role) return;
    setBusy(true);
    try {
      const res: any = await api.listGrants(role);
      setGroups(res.groups ?? []);
      setGrantsParent(res.grant_parent ?? "");
      setHasDirect(!!res.has_direct);
      // detect structural
      const r = roles.find((x) => x.name === role);
      setGrantsStructural(r?.kind === "structural");
      setSelectedGrantsRole(role);
      setError("");
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  useEffect(() => { loadPermissions(); }, []);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Permissions</h1>
        <p className="text-sm text-muted-foreground">Roles, users, and grants. Server is authoritative for every operation.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Tabs value={tab} onValueChange={(v) => {
        setTab(v);
        if (v === "grants" && selectedGrantsRole) loadGrants(selectedGrantsRole);
        if (v !== "grants") loadPermissions();
      }}>
        <TabsList>
          {canManageRoles && <TabsTrigger value="roles">Roles</TabsTrigger>}
          {canManageUsers && <TabsTrigger value="users">Users</TabsTrigger>}
          {canManageRoles && <TabsTrigger value="grants">Grants</TabsTrigger>}
        </TabsList>

        <TabsContent value="roles" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Create role</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Input value={newRole} onChange={(e) => setNewRole(e.target.value)} placeholder="Role name" className="max-w-xs" />
              <Select value={newParent} onValueChange={setNewParent}>
                <SelectTrigger className="w-[220px]"><SelectValue /></SelectTrigger>
                <SelectContent>{parentOptions.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={newAccess} onValueChange={setNewAccess}>
                <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="No access">No access</SelectItem><SelectItem value="Read-only">Read-only</SelectItem><SelectItem value="Full access">Full access</SelectItem></SelectContent>
              </Select>
              <Button disabled={busy || !newRole} onClick={async () => {
                try { await api.createRole(newRole, newParent, newAccess); setNewRole(""); loadPermissions(); setTab("grants"); } catch (e: any) { setError(String(e)); }
              }}>{busy ? "Working…" : "Create role"}</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Roles</CardTitle><CardDescription>{roles.length} role(s)</CardDescription></CardHeader>
            <CardContent>
              <Table>
                <TableHeader><TableRow><TableHead>Role</TableHead><TableHead>Kind</TableHead><TableHead>Held by</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
                <TableBody>
                  {roles.map((r: any) => (
                    <TableRow key={r.name}>
                      <TableCell className="font-semibold">{r.name} {r.built_in && <Badge variant="secondary" className="ml-2">built-in</Badge>} {r.parent && <span className="ml-2 text-xs text-muted-foreground">inherits {r.parent}</span>}</TableCell>
                      <TableCell className="text-muted-foreground">{r.kind}</TableCell>
                      <TableCell>{r.users_text ?? r.usersText ?? "—"}</TableCell>
                      <TableCell className="text-amber-600 text-xs">{r.reason ?? ""}</TableCell>
                      <TableCell className="text-right"><Button size="sm" variant="destructive" disabled={!r.removable || busy} onClick={async () => { try { await api.removeRole(r.name); loadPermissions(); } catch (e: any) { setError(String(e)); } }}>Remove</Button></TableCell>
                    </TableRow>
                  ))}
                  {roles.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No roles.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="users" className="space-y-4">
          <Card>
            <CardContent className="pt-4">
              <Table>
                <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Role</TableHead><TableHead></TableHead></TableRow></TableHeader>
                <TableBody>
                  {users.map((u: any) => (
                    <TableRow key={u.username}>
                      <TableCell><div className="font-medium">{u.username}</div><div className="text-xs text-muted-foreground">{u.email}</div></TableCell>
                      <TableCell>
                        <Select value={u.role} onValueChange={async (role) => {
                          if (role === u.role) return;
                          try { await api.assignUserRole(u.username, role); loadPermissions(); } catch (e: any) { setError(String(e)); }
                        }} disabled={!u.editable || busy}>
                          <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
                          <SelectContent>{editableRoles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{!u.editable ? "You do not outrank this user" : ""}</TableCell>
                    </TableRow>
                  ))}
                  {users.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">No users.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Reset password</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Select value={resetUser} onValueChange={setResetUser}>
                <SelectTrigger className="w-[200px]"><SelectValue placeholder="User" /></SelectTrigger>
                <SelectContent>{editableUsernames.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
              </Select>
              <Input type="password" value={resetPw} onChange={(e) => setResetPw(e.target.value)} placeholder="New password" className="max-w-xs" />
              <Input type="password" value={resetPw2} onChange={(e) => setResetPw2(e.target.value)} placeholder="Confirm password" className="max-w-xs" />
              <Button disabled={busy || !resetUser} onClick={async () => {
                try { await api.resetUserPassword(resetUser, resetPw, resetPw2); setResetPw(""); setResetPw2(""); } catch (e: any) { setError(String(e)); }
              }}>{busy ? "Working…" : "Reset"}</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="grants" className="space-y-4">
          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="flex gap-2">
                <Select value={selectedGrantsRole} onValueChange={(v) => loadGrants(v)}>
                  <SelectTrigger className="w-[220px]"><SelectValue placeholder="Role" /></SelectTrigger>
                  <SelectContent>{editableRoles.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                </Select>
                <div className="ml-auto flex gap-2">
                  <Button variant="outline" size="sm" disabled={busy} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, "read-everything"); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>Read everything</Button>
                  <Button variant="outline" size="sm" disabled={busy} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, "full-everything"); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>Full access</Button>
                  <Button variant="outline" size="sm" disabled={busy || !hasDirect} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, "start-over"); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>Start over</Button>
                </div>
              </div>
              {grantsStructural && <p className="text-xs text-amber-600">Structural role: read is the only thing it may ever hold.</p>}
              {grantsParent && <p className="text-xs text-muted-foreground">Inherits every grant of {grantsParent}.</p>}
            </CardContent>
          </Card>

            {groups.map((group) => (
            <Card key={group.title}>
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base">{group.title}</CardTitle>
                  {group.global && <Badge variant="secondary">everything</Badge>}
                  <div className="ml-auto flex gap-1">
                    <Button variant="ghost" size="sm" disabled={busy || group.rows.filter((r) => r.wildcard).length === 0} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, `group-read|${group.global ? "__global__" : group.title}`); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>Read-only</Button>
                    <Button variant="ghost" size="sm" disabled={busy || group.rows.filter((r) => r.wildcard).length === 0} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, `group-full|${group.global ? "__global__" : group.title}`); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>Full access</Button>
                    <Button variant="ghost" size="sm" disabled={busy || !group.rows.some((r) => r.cells.some((c) => c.direct))} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, `group-clear|${group.global ? "__global__" : group.title}`); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>Clear</Button>
                  </div>
                </div>
                {/* column header row like web/tests: read insert update delete export import */}
                <div className="flex gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <span className="w-[150px] shrink-0" />
                  {ACTIONS.map((a) => <span key={a} className="w-12 text-center">{a}</span>)}
                  <span className="ml-auto" />
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {group.rows.map((row) => (
                  <div key={row.object} className="flex items-center gap-2">
                    <div className="w-[150px] shrink-0">
                      <div className="text-sm font-medium">{row.label}{row.wildcard && <span className="ml-1 text-xs text-muted-foreground">*</span>}</div>
                      <div className="text-xs text-muted-foreground">{row.note}</div>
                    </div>
                    <div className="flex gap-1">
                      {ACTIONS.map((action) => {
                        const cell = row.cells.find((c) => c.action === action);
                        if (!cell) return <span key={action} className="h-7 w-12" />;
                        return <Cell key={cell.action} cell={cell} onToggle={async () => {
                          try { await api.toggleGrantForRole(selectedGrantsRole, row.object, cell.action); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); }
                        }} />;
                      })}
                    </div>
                    <div className="ml-auto flex gap-1">
                      <Button variant="ghost" size="sm" disabled={busy} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, `row-full|${row.object}`); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>All</Button>
                      <Button variant="ghost" size="sm" disabled={busy || !row.cells.some((c) => c.direct)} onClick={async () => { try { await api.applyGrantShortcut(selectedGrantsRole, `row-clear|${row.object}`); loadGrants(selectedGrantsRole); } catch (e: any) { setError(String(e)); } }}>None</Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
          {groups.length === 0 && selectedGrantsRole && <Alert><AlertDescription>No grantable objects for this role. Create tables first or check your permissions.</AlertDescription></Alert>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
