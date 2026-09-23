import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/stores/app";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { connectionsApi as api, type Connection, type Registry, type DeviceSession, type Environment } from "./api";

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
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const reload = async () => setRegistry(await api.list());
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError(String(e)); } finally { setBusy(false); }
  };
  useEffect(() => { void reload().catch((e) => setError(String(e))); }, []);
  function edit(c: Connection | null) { setEditing(c); setName(c?.name ?? ""); setEndpoint(c?.endpoint ?? ""); setEnvironment(c?.environment ?? "unspecified"); }
  return <main className="mx-auto w-full max-w-5xl space-y-6 overflow-auto p-6">
    <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">Connections and devices</h1><Link to={authenticated ? "/home" : "/login"}>Back</Link></div>
    {error && <p role="alert" className="text-destructive whitespace-pre-wrap">{error}</p>}
    <p>Choose the ERP server to use. Your account and company are selected separately after connecting. NetBird must already provide network access to remote servers.</p>
    <fieldset disabled={busy} className="space-y-4">
      <legend className="font-semibold">Saved connections</legend>
      {registry?.connections.map((c) => <section key={c.id} className="space-y-2 rounded border p-3">
        <h2 className="font-semibold">{c.name} · {c.environment}{c.managed ? " · Managed" : ""}{registry.default_connection === c.id ? " · Default" : ""}</h2>
        <p className="break-all">{c.endpoint}</p><p className="text-sm">{c.server_id ? `Server: ${c.server_id}` : "Identity will be recorded on first connection"}</p>
        {c.last_connected_at && <p className="text-sm">Last connected: {formatLocalDateTime(c.last_connected_at * 1000)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void run(() => api.select(c.id))}>Connect</Button>
          <Button variant="outline" onClick={() => void run(async () => { await api.startup(c.id, registry.startup); await reload(); })}>Use by default</Button>
          {!c.managed && <><Button variant="outline" onClick={() => edit(c)}>Edit</Button><Button variant="outline" onClick={() => void run(async () => { if (window.confirm(`Forget ${c.name} and its saved sign-in? This does not revoke a remote session.`)) { await api.remove(c.id); await reload(); } })}>Forget</Button></>}
        </div>
      </section>)}
      <label className="flex gap-2"><input type="checkbox" checked={registry?.startup === "ask"} onChange={(e) => void run(async () => { await api.startup(registry?.default_connection ?? null, e.target.checked ? "ask" : "default_connection"); await reload(); })} />Ask which connection to use at startup</label>
      <form className="space-y-3 rounded border p-4" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api.save({ id: editing?.id ?? crypto.randomUUID(), name, endpoint, environment, server_id: editing?.server_id ?? null, last_connected_at: editing?.last_connected_at ?? null, remembered_username: null, managed: false });
        edit(null); await reload();
      }); }}>
        <h2 className="font-semibold">{editing ? "Edit connection" : "Add connection"}</h2>
        <label className="block">Name<Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} /></label>
        <label className="block">Server address<Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="http://server:50051" required /></label>
        <label className="block">Environment <select value={environment} onChange={(e) => setEnvironment(e.target.value as Environment)}><option value="unspecified">Unspecified</option><option value="production">Production</option><option value="test">Test</option></select></label>
        <Button type="submit">Save connection</Button>{editing && <Button type="button" variant="outline" onClick={() => edit(null)}>Cancel</Button>}
      </form>
      <details className="space-y-3"><summary>Import or export connection settings</summary><p>Exports contain server addresses and identities, without passwords or session credentials.</p>
        <textarea aria-label="Connection settings JSON" className="h-40 w-full rounded border p-2" value={document} onChange={(e) => setDocument(e.target.value)} />
        <Button variant="outline" onClick={() => void run(async () => { setDocument(await api.export()); })}>Export to text</Button>{" "}
        <Button variant="outline" onClick={() => void run(async () => { await api.import(document); setDocument(""); await reload(); })}>Import text</Button>
      </details>
      {authenticated && <section className="space-y-3 border-t pt-4"><h2 className="font-semibold">Signed-in devices</h2>
        <p>Revoke a lost device here. Revocation ends its ERP session; NetBird network membership is managed separately.</p>
        <label className="block">User ID (leave empty for your devices; managing others requires permission)<Input value={userId} onChange={(e) => setUserId(e.target.value)} /></label>
        <Button onClick={() => void run(async () => setSessions(await api.sessions(userId)))}>Refresh devices</Button>{" "}
        <Button variant="destructive" onClick={() => void run(async () => { if (window.confirm("Sign out all your devices, including this one?")) { await api.revokeAll(); window.location.reload(); } })}>Sign out all my devices</Button>
        <div className="overflow-auto"><table className="w-full text-left"><thead><tr><th>Device</th><th>Last activity</th><th>Expires</th><th>Status</th><th /></tr></thead><tbody>
          {sessions.map((s) => <tr key={s.id}><td>{s.device_label}{s.current ? " (this device)" : ""}</td><td>{formatLocalDateTime(s.last_activity_at_unix_seconds * 1000)}</td><td>{formatLocalDateTime(s.expires_at_unix_seconds * 1000)}</td><td>{s.revoked ? "Ended" : "Active"}</td><td><Button variant="outline" disabled={s.revoked} onClick={() => void run(async () => { if (window.confirm(`Sign out ${s.device_label}?`)) { await api.revoke(s.id); if (s.current) window.location.reload(); else setSessions(await api.sessions(userId)); } })}>Revoke</Button></td></tr>)}
        </tbody></table></div>
      </section>}
    </fieldset>
  </main>;
}
