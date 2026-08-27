import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useWorkspace } from "@/stores/app";

export function LinkPicker({
  open,
  onOpenChange,
  fieldName,
  targetTable,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  fieldName: string;
  targetTable: string;
  onSelect: (id: string) => void;
}) {
  const ws = useWorkspace();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);

  async function search(append = false) {
    const profile = ws.selectedProfileForTable || ws.selectedProfile;
    if (!profile || !targetTable) return;
    setBusy(true);
    try {
      const offset = append ? results.length : 0;
      const res: any = await api.search(profile, targetTable, q, 60, offset);
      const hits: any[] = res.hits ?? res.results ?? [];
      const mapped = hits.map((h: any) => ({
        id: String(h.id),
        label: h.row_display_values?.join(" · ") || h.content_json?.slice(0, 80) || String(h.id),
        table: h.table_name ?? targetTable,
        preview: h.content_json ?? "",
      }));
      setResults(append ? [...results, ...mapped] : mapped);
      setHasMore(hits.length === 60);
    } catch {} finally { setBusy(false); }
  }

  useEffect(() => { if (open) search(false); }, [open, targetTable]);
  useEffect(() => { const id = setTimeout(() => { if (open) search(false); }, 300); return () => clearTimeout(id); }, [q]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Choose {fieldName || targetTable}</DialogTitle>
          <DialogDescription>Related-record picker – type to search. Supports %column, %data, %order_by.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search related records…" autoFocus />
          <div className="max-h-[320px] overflow-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>Label</TableHead><TableHead>Table</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {results.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.label}</TableCell>
                    <TableCell><Badge variant="outline">{r.table}</Badge></TableCell>
                    <TableCell className="text-right"><Button size="sm" onClick={() => { onSelect(r.id); onOpenChange(false); }}>Select</Button></TableCell>
                  </TableRow>
                ))}
                {results.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">{busy ? "Searching…" : "No results."}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {hasMore && <Button variant="outline" size="sm" onClick={() => search(true)}>Load more</Button>}
          <p className="text-xs text-muted-foreground">↑/↓ select · Enter choose · Esc close</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function WorkspacePicker({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSelect: (profile: string, table: string, id: string) => void;
}) {
  const ws = useWorkspace();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const requestSequence = useRef(0);
  const profile = ws.selectedProfileForTable || ws.selectedProfile;

  useEffect(() => {
    setResults([]);
  }, [profile]);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    if (!open || !q.trim()) { setResults([]); return; }
    const id = setTimeout(async () => {
      if (!profile) return;
      try {
        const res: any = await api.search(profile, null, q, 60, 0);
        if (requestId !== requestSequence.current) return;
        const hits: any[] = res.hits ?? [];
        setResults(hits.map((hit) => ({ ...hit, profile_name: profile })));
      } catch {}
    }, 300);
    return () => clearTimeout(id);
  }, [q, open, profile]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Workspace search</DialogTitle>
          <DialogDescription>Search across all tables in the workspace.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search workspace…" autoFocus />
          <div className="max-h-[320px] overflow-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>Label</TableHead><TableHead>Table</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {results.map((h: any) => (
                  <TableRow key={`${h.table_name}:${h.id}`}>
                    <TableCell>{h.row_display_values?.join(" · ") || h.id}</TableCell>
                    <TableCell><Badge variant="outline">{h.table_name}</Badge></TableCell>
                    <TableCell className="text-right"><Button size="sm" onClick={() => { onSelect(h.profile_name, h.table_name, String(h.id)); onOpenChange(false); }}>Open</Button></TableCell>
                  </TableRow>
                ))}
                {results.length === 0 && <TableRow><TableCell colSpan={3} className="text-center text-muted-foreground">No results.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
