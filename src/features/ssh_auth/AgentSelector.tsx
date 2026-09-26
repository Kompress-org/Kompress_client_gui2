import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { translateError } from "@/i18n";
import { sshAuth, type AgentKeys, type AgentOptions } from "./api";

export type KeySelection = { fingerprint: string; agent: AgentOptions };
export function AgentSelector({ value, onChange, disabled = false, id }: {
  value: KeySelection; onChange: (value: KeySelection) => void; disabled?: boolean; id: string;
}) {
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
      if (!found.keys.length) setError("No supported keys available. Unlock your agent and load an Ed25519, ECDSA (P-256/P-384/P-521), or RSA key (3072–8192 bits).");
    } catch (error) { setLoaded(null); onChange({ ...value, fingerprint: "" }); setError(translateError(error)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <div className="space-y-2">
    <p className="text-sm text-muted-foreground">Click Load agent keys to check your SSH agent connection and find keys. Unlock or add a key there if none appears.</p>
    {result && <div id={`${id}-agent-status`} role="status" className="flex items-start gap-2 text-sm">
      <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-text" />
      <div className="min-w-0 space-y-1">
        <p className="text-success-text">{value.agent.socket ? "SSH agent connected" : "SSH agent detected automatically"}</p>
        <p id={`${id}-detected-socket`} className="break-all font-mono text-muted-foreground">{result.socket}</p>
      </div>
    </div>}
    <details className="rounded border p-3">
      <summary className="cursor-pointer text-sm">Use a different SSH agent (advanced)</summary>
      <div className="space-y-2 pt-3">
        <Label htmlFor={`${id}-socket`}>Agent socket path or named pipe</Label>
        <Input id={`${id}-socket`} value={value.agent.socket ?? ""} disabled={disabled || busy}
          placeholder={result?.socket ?? "Path to another SSH agent"} aria-describedby={`${id}-socket-help`}
          onChange={(e) => { setLoaded(null); setError(""); onChange({ fingerprint: "", agent: { socket: e.target.value || null } }); }} />
        <p id={`${id}-socket-help`} className="text-sm text-muted-foreground">Leave blank to use your system SSH agent. Enter a path to use another agent, then click Load agent keys to check it.</p>
      </div>
    </details>
    <Button type="button" variant="outline" disabled={disabled || busy} onClick={() => void load()}>{busy ? "Loading keys…" : "Load agent keys"}</Button>
    <Label htmlFor={`${id}-key`}>SSH key</Label>
    <Select value={value.fingerprint} onValueChange={(fingerprint) => onChange({ ...value, fingerprint })} disabled={disabled || busy || !keys.length}>
      <SelectTrigger id={`${id}-key`} className="w-full min-w-0 [&_[data-slot=select-value]]:truncate" title={value.fingerprint || "Choose a key"}><SelectValue placeholder="Choose a key" /></SelectTrigger>
      <SelectContent className="max-w-[calc(100vw-2rem)]">{keys.map((key) => <SelectItem key={key.fingerprint} value={key.fingerprint}><span className="break-all">{key.fingerprint}</span></SelectItem>)}</SelectContent>
    </Select>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
