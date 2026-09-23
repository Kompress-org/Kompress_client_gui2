import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageHeaderRow, PageLayout, PageViewport } from "@/components/layout/PageLayout";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";
import { useAuth } from "@/stores/app";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { connectionsApi as api, type Connection, type Registry, type DeviceSession, type Environment } from "./api";

type Confirmation =
  | { kind: "forget"; connection: Connection }
  | { kind: "revoke"; session: DeviceSession }
  | { kind: "revoke-all" };

type Section = "connections" | "editor" | "settings" | "devices";

export default function ConnectionsPage() {
  const authenticated = useAuth((s) => s.authenticated);
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [name, setName] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [environment, setEnvironment] = useState<Environment>("unspecified");
  const [document, setDocument] = useState("");
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [userId, setUserId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [section, setSection] = useState<Section>("connections");
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const reload = async () => setRegistry(await api.list());
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return false;
    setBusy(true); setError("");
    try { await work(); return true; } catch (e) { setError(String(e)); return false; } finally { setBusy(false); }
  };
  useEffect(() => { void reload().catch((e) => setError(String(e))); }, []);
  function edit(c: Connection | null) { setEditing(c); setName(c?.name ?? ""); setEndpoint(c?.endpoint ?? ""); setEnvironment(c?.environment ?? "unspecified"); setSection(c ? "editor" : "connections"); }
  function requestConfirmation(next: Confirmation) { setError(""); setConfirmation(next); }
  async function confirmAction() {
    if (!confirmation) return;
    const action = confirmation;
    const succeeded = await run(async () => {
      if (action.kind === "forget") { await api.remove(action.connection.id); await reload(); }
      else if (action.kind === "revoke-all") { await api.revokeAll(); window.location.reload(); }
      else {
        await api.revoke(action.session.id);
        if (action.session.current) window.location.reload();
        else setSessions(await api.sessions(userId));
      }
    });
    if (succeeded) setConfirmation(null);
  }
  const page = (
    <PageLayout>
      <PageHeaderRow>
        <PageHeader
          title="Connections and devices"
          description="Choose the ERP server to use. Your account and company are selected separately after connecting. NetBird must already provide network access to remote servers."
        />
        <Button variant="outline" asChild><Link to={authenticated ? "/home" : "/login"}>Back</Link></Button>
      </PageHeaderRow>

      {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}

      <fieldset disabled={busy}>
        <legend className="sr-only">Connection and device actions</legend>
        <SectionSwitcher<Section>
          value={section}
          onSwitch={setSection}
          label="Connection and device sections"
          className="space-y-4"
          sections={[
            { value: "connections", label: "Saved connections" },
            { value: "editor", label: editing ? "Edit connection" : "Add connection" },
            { value: "settings", label: "Import / export" },
            { value: "devices", label: "Signed-in devices", hidden: !authenticated },
          ]}
        >
          <TabsContent value="connections" className="space-y-4">
            <div className="grid gap-3 lg:grid-cols-2">
              {registry?.connections.map((c) => (
                <Card key={c.id} className="gap-3 py-4">
                  <CardHeader>
                    <CardTitle className="break-words text-base">{c.name} · {c.environment}{c.managed ? " · Managed" : ""}{registry.default_connection === c.id ? " · Default" : ""}</CardTitle>
                    <CardDescription className="break-all">{c.endpoint}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <p className="text-sm text-muted-foreground">{c.server_id ? `Server: ${c.server_id}` : "Identity will be recorded on first connection"}</p>
                    {c.last_connected_at && <p className="text-sm text-muted-foreground">Last connected: {formatLocalDateTime(c.last_connected_at * 1000)}</p>}
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => void run(() => api.select(c.id))}>Connect</Button>
                      <Button variant="outline" onClick={() => void run(async () => { await api.startup(c.id, registry.startup); await reload(); })}>Use by default</Button>
                      {!c.managed && <>
                        <Button variant="outline" onClick={() => edit(c)}>Edit</Button>
                        <Button variant="destructive" onClick={() => requestConfirmation({ kind: "forget", connection: c })}>Forget</Button>
                      </>}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="connections-ask-startup" checked={registry?.startup === "ask"} disabled={busy || !registry} onCheckedChange={(checked) => void run(async () => { await api.startup(registry?.default_connection ?? null, checked === true ? "ask" : "default_connection"); await reload(); })} />
              <Label htmlFor="connections-ask-startup">Ask which connection to use at startup</Label>
            </div>
          </TabsContent>

          <TabsContent value="editor">
            <Card>
              <CardHeader><CardTitle>{editing ? "Edit connection" : "Add connection"}</CardTitle></CardHeader>
              <CardContent>
                <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
                  await api.save({ id: editing?.id ?? crypto.randomUUID(), name, endpoint, environment, server_id: editing?.server_id ?? null, last_connected_at: editing?.last_connected_at ?? null, remembered_username: null, managed: false });
                  edit(null); await reload();
                }); }}>
                  <div className="space-y-2">
                    <Label htmlFor="connection-name">Name</Label>
                    <Input id="connection-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="connection-endpoint">Server address</Label>
                    <Input id="connection-endpoint" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="http://server:50051" required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="connection-environment">Environment</Label>
                    <Select value={environment} onValueChange={(value) => { if (value === "unspecified" || value === "production" || value === "test") setEnvironment(value); }}>
                      <SelectTrigger id="connection-environment"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unspecified">Unspecified</SelectItem>
                        <SelectItem value="production">Production</SelectItem>
                        <SelectItem value="test">Test</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-end gap-2">
                    <Button type="submit">Save connection</Button>
                    {editing && <Button type="button" variant="outline" onClick={() => edit(null)}>Cancel</Button>}
                  </div>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="settings">
            <Card>
              <CardHeader>
                <CardTitle>Import or export connection settings</CardTitle>
                <CardDescription>Exports contain server addresses and identities, without passwords or session credentials.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Label htmlFor="connection-settings-json">Connection settings JSON</Label>
                <Textarea id="connection-settings-json" className="min-h-40" value={document} onChange={(e) => setDocument(e.target.value)} />
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => void run(async () => { setDocument(await api.export()); })}>Export to text</Button>
                  <Button variant="outline" onClick={() => void run(async () => { await api.import(document); setDocument(""); await reload(); })}>Import text</Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {authenticated && <TabsContent value="devices">
            <Card>
              <CardHeader>
                <CardTitle>Signed-in devices</CardTitle>
                <CardDescription>Revoke a lost device here. Revocation ends its ERP session; NetBird network membership is managed separately.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-48 flex-1 space-y-2">
                    <Label htmlFor="device-user-id">User ID (leave empty for your devices; managing others requires permission)</Label>
                    <Input id="device-user-id" value={userId} onChange={(e) => setUserId(e.target.value)} />
                  </div>
                  <Button onClick={() => void run(async () => setSessions(await api.sessions(userId)))}>Refresh devices</Button>
                  <Button variant="destructive" onClick={() => requestConfirmation({ kind: "revoke-all" })}>Sign out all my devices</Button>
                </div>
                <Table>
                  <TableHeader><TableRow><TableHead>Device</TableHead><TableHead>Last activity</TableHead><TableHead>Expires</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Action</span></TableHead></TableRow></TableHeader>
                  <TableBody>
                    {sessions.map((s) => <TableRow key={s.id}>
                      <TableCell>{s.device_label}{s.current ? " (this device)" : ""}</TableCell>
                      <TableCell>{formatLocalDateTime(s.last_activity_at_unix_seconds * 1000)}</TableCell>
                      <TableCell>{formatLocalDateTime(s.expires_at_unix_seconds * 1000)}</TableCell>
                      <TableCell>{s.revoked ? "Ended" : "Active"}</TableCell>
                      <TableCell><Button variant="outline" disabled={s.revoked} onClick={() => requestConfirmation({ kind: "revoke", session: s })}>Revoke</Button></TableCell>
                    </TableRow>)}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>}
        </SectionSwitcher>
      </fieldset>

      <ConfirmDialog
        open={confirmation !== null}
        onOpenChange={(open) => { if (!open) setConfirmation(null); }}
        title={confirmation?.kind === "forget" ? `Forget ${confirmation.connection.name}?` : confirmation?.kind === "revoke-all" ? "Sign out all your devices?" : "Sign out device?"}
        description={confirmation?.kind === "forget" ? "This forgets its saved sign-in but does not revoke a remote session." : confirmation?.kind === "revoke-all" ? "This includes this device." : confirmation?.kind === "revoke" ? `Sign out ${confirmation.session.device_label}?` : undefined}
        confirmLabel={confirmation?.kind === "forget" ? "Forget" : "Sign out"}
        destructive
        busy={busy}
        onConfirm={() => void confirmAction()}
      >
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </ConfirmDialog>
    </PageLayout>
  );
  return authenticated ? page : <PageViewport standalone>{page}</PageViewport>;
}
