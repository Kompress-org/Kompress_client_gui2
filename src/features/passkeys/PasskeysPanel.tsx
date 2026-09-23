import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { translateError } from "@/i18n";
import { passkeysApi as api, type Passkey } from "./api";

export function PasskeysPanel() {
  const [keys, setKeys] = useState<Passkey[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [label, setLabel] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function reload() { setKeys(await api.list()); setLoaded(true); }
  useEffect(() => { void reload().catch((error) => setError(translateError(error))); }, []);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !loaded) return;
    setBusy(true); setError(""); setMessage("Complete the passkey prompt in your browser.");
    const current = password; setPassword("");
    try { await api.register(label.trim(), current); setLabel(""); await reload(); setMessage("Passkey registered. Add a second passkey as a backup."); }
    catch (error) { setError(translateError(error)); setMessage(""); }
    finally { setBusy(false); }
  }
  async function remove(key: Passkey) {
    if (busy || !window.confirm(`Remove “${key.label}” and sign out all your devices?${keys.length === 1 ? " This is your last passkey; your account will use password authentication." : ""}`)) return;
    setBusy(true); setError(""); setMessage("Confirm removal with a passkey in your browser.");
    try { await api.remove(key.id); window.location.hash = "#/login"; window.location.reload(); }
    catch (error) { setError(translateError(error)); setMessage(""); setBusy(false); }
  }
  return <Card>
    <CardHeader><CardTitle>Passkeys</CardTitle><CardDescription>Use your device PIN, biometrics, or a security key to sign in. Register a backup before relying on a single device.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {message && <p role="status">{message}</p>}
      <ul className="space-y-2">{keys.map((key) => <li key={key.id} className="flex items-center justify-between gap-4"><span>{key.label}</span><Button variant="destructive" disabled={busy} onClick={() => void remove(key)}>Remove</Button></li>)}</ul>
      <form onSubmit={add} className="space-y-3">
        <div className="space-y-2"><Label htmlFor="passkey-name">Passkey name</Label><Input id="passkey-name" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={120} required disabled={busy || !loaded} placeholder="Work laptop or backup key" /></div>
        {loaded && keys.length === 0 && <div className="space-y-2"><Label htmlFor="passkey-password">Current password, to authorize your first passkey</Label><Input id="passkey-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required disabled={busy} /></div>}
        <Button type="submit" disabled={busy || !loaded || !label.trim()}>Add passkey</Button>
      </form>
    </CardContent>
  </Card>;
}
