import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { translateError } from "@/i18n";
import { sshAuth, type AgentKey, type AgentOptions } from "./api";

export type KeySelection = { fingerprint: string; agent: AgentOptions };
export function AgentSelector({ value, onChange, disabled = false, id }: {
  value: KeySelection; onChange: (value: KeySelection) => void; disabled?: boolean; id: string;
}) {
  const [keys, setKeys] = useState<AgentKey[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  async function load() {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    onChange({ ...value, fingerprint: "" });
    try {
      const found = await sshAuth.agentKeys(value.agent);
      setKeys(found);
      if (!found.length) setError("No supported keys available. Unlock your agent and load an Ed25519, ECDSA (P-256/P-384/P-521), or RSA key (3072–8192 bits).");
    } catch (error) { setKeys([]); setError(translateError(error)); }
    finally { pending.current = false; setBusy(false); }
  }
  return <div className="space-y-2">
    <p className="text-sm text-muted-foreground">Click Load agent keys to find keys in your system SSH agent. Unlock or add a key there if none appears.</p>
    <details className="rounded border p-3">
      <summary className="cursor-pointer text-sm">Use a different SSH agent (advanced)</summary>
      <div className="space-y-2 pt-3">
        <Label htmlFor={`${id}-socket`}>Agent socket path or named pipe</Label>
        <Input id={`${id}-socket`} value={value.agent.socket ?? ""} disabled={disabled || busy}
          placeholder="Path to another SSH agent" onChange={(e) => { setKeys([]); setError(""); onChange({ fingerprint: "", agent: { socket: e.target.value || null } }); }} />
        <p className="text-sm text-muted-foreground">Only enter a path if your key is in another agent.</p>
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
