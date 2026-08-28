import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useWorkspace } from "@/stores/app";
import { nextPickerIndex } from "@/lib/forms/pickerNavigation";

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
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const resultsId = useId();
  const requestSequence = useRef(0);
  const resultsRef = useRef<any[]>([]);
  resultsRef.current = results;

  async function search(append = false) {
    const requestId = ++requestSequence.current;
    const profile = ws.selectedProfileForTable || ws.selectedProfile;
    if (!profile || !targetTable) return;
    setBusy(true);
    try {
      const offset = append ? resultsRef.current.length : 0;
      const res: any = await api.search(profile, targetTable, q, 60, offset);
      if (requestId !== requestSequence.current) return;
      const hits: any[] = res.hits ?? res.results ?? [];
      const mapped = hits.map((h: any) => ({
        id: String(h.id),
        label: h.row_display_values?.join(" · ") || h.content_json?.slice(0, 80) || String(h.id),
        table: h.table_name ?? targetTable,
        preview: h.content_json ?? "",
      }));
      if (!append) setHighlightedIndex(null);
      const nextResults = append ? [...resultsRef.current, ...mapped] : mapped;
      resultsRef.current = nextResults;
      setResults(nextResults);
      setHasMore(hits.length === 60);
    } catch {} finally {
      if (requestId === requestSequence.current) setBusy(false);
    }
  }

  useEffect(() => {
    setHighlightedIndex(null);
    if (open) search(false);
    else requestSequence.current += 1;
  }, [open, targetTable]);
  useEffect(() => {
    requestSequence.current += 1;
    setHighlightedIndex(null);
    resultsRef.current = [];
    setResults([]);
    setHasMore(false);
    const id = setTimeout(() => { if (open) search(false); }, 300);
    return () => clearTimeout(id);
  }, [q]);

  function chooseResult(index: number) {
    const result = results[index];
    if (!result) return;
    onSelect(result.id);
    onOpenChange(false);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((current) => nextPickerIndex(current, results.length, event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && highlightedIndex !== null) {
      event.preventDefault();
      chooseResult(highlightedIndex);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Choose {fieldName || targetTable}</DialogTitle>
          <DialogDescription>Related-record picker – type to search. Supports %column, %data, %order_by.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search related records…"
            autoFocus
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-haspopup="grid"
            aria-controls={resultsId}
            aria-activedescendant={highlightedIndex === null ? undefined : `${resultsId}-result-${highlightedIndex}`}
          />
          <div className="max-h-[320px] overflow-auto rounded-lg border">
            <Table id={resultsId} role="grid">
              <TableHeader><TableRow><TableHead>Label</TableHead><TableHead>Table</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {results.map((r, index) => (
                  <TableRow
                    key={r.id}
                    id={`${resultsId}-result-${index}`}
                    aria-selected={highlightedIndex === index}
                    data-state={highlightedIndex === index ? "selected" : undefined}
                    onMouseEnter={() => setHighlightedIndex(index)}
                  >
                    <TableCell className="font-medium">{r.label}</TableCell>
                    <TableCell><Badge variant="outline">{r.table}</Badge></TableCell>
                    <TableCell className="text-right"><Button size="sm" onClick={() => chooseResult(index)}>Select</Button></TableCell>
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
