import { useRef, useState } from "react";
import { authRecoveryEvent } from "@/api/tauri";
import { requestConfirm } from "@/lib/confirmService";
import { advanceGeneration } from "@/features/connection_management/context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { translateError } from "@/i18n";
import { sshAuth, type RegisteredKey } from "./api";
import { AgentSelector, type KeySelection } from "./AgentSelector";

export function SshKeysPanel() {
  const [selection, setSelection] = useState<KeySelection>({ fingerprint: "", agent: { socket: null } });
  const [label, setLabel] = useState("");
  const [password, setPassword] = useState("");
  const [target, setTarget] = useState("");
  const [keys, setKeys] = useState<RegisteredKey[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (error) { setError(translateError(error)); }
    finally { setPassword(""); pending.current = false; setBusy(false); }
  }
  async function refresh() { setKeys(await sshAuth.list(target.trim())); setLoaded(true); }
  return <Card>
    <CardHeader><CardTitle>SSH-agent sign-in (optional)</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <p>Your agent keeps the private key. Register a public key here to use it for future sign-ins.</p>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {message && <p role="status">{message}</p>}
      <Label htmlFor="ssh-current-password">Current ERP password (required to add or remove keys)</Label>
      <Input id="ssh-current-password" type="password" autoComplete="current-password" value={password} disabled={busy} onChange={(e) => setPassword(e.target.value)} />
      <AgentSelector id="ssh-register" value={selection} onChange={setSelection} disabled={busy} />
      <Label htmlFor="ssh-key-label">Key label</Label>
      <Input id="ssh-key-label" maxLength={120} value={label} disabled={busy} onChange={(e) => setLabel(e.target.value)} />
      <Button disabled={busy || !selection.fingerprint || !label.trim() || !password} onClick={() => void run(async () => {
        await sshAuth.register(selection.fingerprint, selection.agent, label.trim(), password);
        setLabel(""); setMessage("SSH key registered. You can now use it to sign in.");
        if (!target.trim()) await refresh();
      })}>Register key for my account</Button>
      <div className="space-y-2 border-t pt-4">
        <Label htmlFor="ssh-target">Account user ID (leave blank for your account)</Label>
        <Input id="ssh-target" value={target} disabled={busy} onChange={(e) => { setTarget(e.target.value); setKeys([]); setLoaded(false); }} />
        <p className="text-sm text-muted-foreground">Managing another account requires administrator permission.</p>
        <Button variant="outline" disabled={busy} onClick={() => void run(refresh)}>Show registered keys</Button>
        {loaded && !keys.length && <p>No registered keys.</p>}
        {keys.map((key) => <div key={key.id} className="space-y-2 rounded border p-3">
          <p>{key.label}</p><p className="break-all font-mono text-sm">{key.fingerprint}</p>
          <Button variant="destructive" disabled={busy || !password} onClick={() => void run(async () => {
            if (!await requestConfirm({
              title: `Remove ${key.label}?`,
              description: "This key will no longer work for sign-in. Sessions using it will be signed out, including this session if you used this key.",
              confirmLabel: "Remove key and sign out sessions",
              cancelLabel: "Cancel",
              destructive: true,
            })) return;
            const ended = await sshAuth.remove(key.id, password, target.trim());
            if (ended) {
              advanceGeneration();
              window.dispatchEvent(new CustomEvent(authRecoveryEvent, { detail: { reason: "unauthenticated", session: null } }));
              return;
            }
            await refresh(); setMessage("Key removed and its sessions revoked.");
          })}>Remove key and revoke its sessions</Button>
        </div>)}
      </div>
    </CardContent>
  </Card>;
}
