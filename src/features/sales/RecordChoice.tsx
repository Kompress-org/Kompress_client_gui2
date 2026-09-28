import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Choice } from "./contracts";

export function RecordChoice({ profile, table, label, onChoose, disabled }: { profile: string; table: string; label: string; onChoose: (value: Choice) => void; disabled: boolean }) {
  const [search, setSearch] = useState(""); const [choices, setChoices] = useState<Choice[]>([]); const [error, setError] = useState("");
  useEffect(() => {
    let alive = true; setChoices([]); setError("");
    if (!table || !search.trim()) return;
    const timer = setTimeout(() => { void api.salesChoices(profile, table, search).then(v => { if (alive) setChoices(v.choices); }).catch(e => { if (alive) setError(translateError(e)); }); }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [profile, table, search]);
  return <div className="space-y-1"><Input aria-label={label} placeholder={label} value={search} disabled={disabled || !table} onChange={e => setSearch(e.target.value)} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {choices.length > 0 && <div className="max-h-48 overflow-y-auto rounded border bg-background p-1">{choices.map(v => <Button key={v.record?.row_id} variant="ghost" className="w-full justify-start" disabled={disabled} onClick={() => { onChoose(v); setSearch(""); setChoices([]); }}>{v.label || v.record?.row_id}</Button>)}</div>}
    {!table && <p className="text-xs text-muted-foreground">{tr("sales-directory-help")}</p>}
  </div>;
}
