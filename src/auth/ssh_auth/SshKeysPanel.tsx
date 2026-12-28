import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useRef, useState } from "react";
import { authRecoveryEvent } from "@/shared/api/transport";
import { requestConfirm } from "@/shared/utils/confirmService";
import { advanceGeneration } from "@/connection_management/context";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Hint } from "@/shared/ui/hint";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { translateError } from "@/i18n";
import { sshAuth, type RegisteredKey } from "./api";
import { AgentSelector, type KeySelection } from "./AgentSelector";

export function SshKeysPanel() {
  useUiLanguage();
  const [selection, setSelection] = useState<KeySelection>({ fingerprint: "", agent: { socket: null } });
  const [label, setLabel] = useState("");
  const [password, setPassword] = useState("");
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
  async function refresh() { setKeys(await sshAuth.list()); setLoaded(true); }
  return <Card>
    <CardHeader className="max-sm:px-4"><CardTitle className="flex items-center gap-1.5">{uiMessage("ui-message-947defa08ef0")}<Hint id="ui-message-dc252c4395ab" /></CardTitle></CardHeader>
    <CardContent className="space-y-4 max-sm:px-4">
      {error && <p role="alert" className="text-destructive-text">{error}</p>}
      {message && <p role="status">{message}</p>}
      <Label htmlFor="ssh-current-password">{uiMessage("ui-message-e478801c31ae")}</Label>
      <Input id="ssh-current-password" type="password" autoComplete="current-password" value={password} disabled={busy} onChange={(e) => setPassword(e.target.value)} />
      <AgentSelector id="ssh-register" value={selection} onChange={setSelection} disabled={busy} />
      <Label htmlFor="ssh-key-label">{uiMessage("ui-message-bcb8ed085533")}</Label>
      <Input id="ssh-key-label" maxLength={120} value={label} disabled={busy} onChange={(e) => setLabel(e.target.value)} />
      <Button className="max-sm:min-h-10 max-sm:w-full" disabled={busy || !selection.fingerprint || !label.trim()} onClick={() => void run(async () => {
        await sshAuth.register(selection.fingerprint, selection.agent, label.trim(), password);
        setLabel(""); setMessage(uiMessage("security-ssh-registered"));
        await refresh();
      })}>{uiMessage("ui-message-f9364a4d10e7")}</Button>
      <div className="space-y-2 border-t pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-medium">{uiMessage("security-registered-keys")}</h3>
          <RefreshButton disabled={busy} onRefresh={() => run(refresh)} />
        </div>
        {loaded && !keys.length && <p>{uiMessage("ui-message-e56bc5a16678")}</p>}
        {keys.map((key) => <div key={key.id} className="space-y-2 rounded border p-3">
          <p className="max-sm:break-words">{key.label}</p><p className="break-all font-mono text-sm">{key.fingerprint}</p>
          <Button variant="destructive" className="max-sm:min-h-10 max-sm:w-full" disabled={busy} onClick={() => void run(async () => {
            if (!await requestConfirm({
              title: uiMessage("connection-remove", { name: key.label }),
              description: uiMessage("ui-message-6db768442bdd"),
              confirmLabel: uiMessage("ui-message-c9dca526dbd2"),
              cancelLabel: uiMessage("bank-cancel"),
              destructive: true,
            })) return;
            const ended = await sshAuth.remove(key.id, password);
            if (ended) {
              advanceGeneration();
              window.dispatchEvent(new CustomEvent(authRecoveryEvent, { detail: { reason: "unauthenticated", session: null } }));
              return;
            }
            await refresh(); setMessage(uiMessage("ui-message-7b71d6f0a374"));
          })}>{uiMessage("ui-message-54f1c76120e0")}</Button>
        </div>)}
      </div>
    </CardContent>
  </Card>;
}
