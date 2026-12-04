import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { translateError } from "@/i18n";
import { sshAuth, type AgentKeys, type AgentOptions } from "./api";

export type KeySelection = { fingerprint: string; agent: AgentOptions };
export function AgentSelector({ value, onChange, disabled = false, id }: {
  value: KeySelection; onChange: (value: KeySelection) => void; disabled?: boolean; id: string;
}) {
  useUiLanguage();
  const [loaded, setLoaded] = useState<{ requestedSocket: string | null; result: AgentKeys } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const result = loaded && loaded.requestedSocket === (value.agent.socket || null) ? loaded.result : null;
  const keys = result?.keys ?? [];
  async function load() {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const found = await sshAuth.agentKeys(value.agent);
      setLoaded({ requestedSocket: value.agent.socket || null, result: found });
      if (!found.keys.some((key) => key.fingerprint === value.fingerprint)) onChange({ ...value, fingerprint: "" });
      if (!found.keys.length) setError(uiMessage("ui-message-3e44404b8aa8"));
    } catch (error) { setLoaded(null); onChange({ ...value, fingerprint: "" }); setError(translateError(error)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <div className="space-y-2">
    {result && <div id={`${id}-agent-status`} role="status" className="flex items-start gap-2 text-sm">
      <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-text" />
      <div className="min-w-0 space-y-1">
        <p className="text-success-text">{value.agent.socket ? uiMessage("security-ssh-connected") : uiMessage("security-ssh-auto")}</p>
        <p id={`${id}-detected-socket`} className="break-all font-mono text-muted-foreground">{result.socket}</p>
      </div>
    </div>}
    <details className="rounded border p-3">
      <summary className="cursor-pointer text-sm max-sm:py-1">{uiMessage("ui-message-4e1396dc5b30")}</summary>
      <div className="space-y-2 pt-3">
        <div className="flex items-center gap-1.5"><Label htmlFor={`${id}-socket`}>{uiMessage("ui-message-d335e1cc1a56")}</Label><Hint id="ui-message-18a62d790ecf" /></div>
        <Input id={`${id}-socket`} value={value.agent.socket ?? ""} disabled={disabled || busy}
          placeholder={result?.socket ?? uiMessage("ui-message-3dc51e8c94da")} aria-describedby={`${id}-socket-help`}
          onChange={(e) => { setLoaded(null); setError(""); onChange({ fingerprint: "", agent: { socket: e.target.value || null } }); }} />
        <p id={`${id}-socket-help`} className="sr-only">{uiMessage("ui-message-18a62d790ecf")}</p>
      </div>
    </details>
    <div className="flex items-center gap-1.5"><Button type="button" variant="outline" className="max-sm:h-auto max-sm:min-h-10 max-sm:min-w-0 max-sm:flex-1 max-sm:whitespace-normal" disabled={disabled || busy} onClick={() => void load()}>{busy ? uiMessage("ui-message-c902f01addd5") : uiMessage("ui-message-5049238293f8")}</Button><Hint id="ui-message-43bda8f52653" /></div>
    <Label htmlFor={`${id}-key`}>{uiMessage("ui-message-911699c76d4a")}</Label>
    <Select value={value.fingerprint} onValueChange={(fingerprint) => onChange({ ...value, fingerprint })} disabled={disabled || busy || !keys.length}>
      <SelectTrigger id={`${id}-key`} className="w-full min-w-0 [&_[data-slot=select-value]]:truncate" title={value.fingerprint || uiMessage("ui-message-68bb8fb8bfd3")}><SelectValue placeholder={uiMessage("ui-message-68bb8fb8bfd3")} /></SelectTrigger>
      <SelectContent className="max-w-[calc(100vw-2rem)]">{keys.map((key) => <SelectItem key={key.fingerprint} value={key.fingerprint}><span className="break-all">{key.fingerprint}</span></SelectItem>)}</SelectContent>
    </Select>
    {error && <p role="alert" className="text-sm text-destructive-text">{error}</p>}
  </div>;
}
