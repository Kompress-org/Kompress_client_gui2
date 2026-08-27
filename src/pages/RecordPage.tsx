import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace, useUi } from "@/stores/app";
import { LinkPicker, WorkspacePicker } from "@/components/picker/LinkPicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, ArrowRight, TriangleAlert, CircleAlert, Focus } from "lucide-react";

type Field = {
  name: string; label: string; value: string; displayValue: string; dataType: string;
  editable: boolean; linkTarget: string; diagnostic: string; diagnosticSeverity: string; details: string;
  modified: boolean; boolean: boolean; date: boolean; time: boolean; datetime: boolean; carryRule: string; carryWritable: boolean;
};

export default function RecordPage() {
  const ws = useWorkspace();
  const ui = useUi();
  const nav = useNavigate();
  const [fields, setFields] = useState<Field[]>([]);
  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recordId, setRecordId] = useState("");
  const [recordCount, setRecordCount] = useState(0);
  const [recordPos, setRecordPos] = useState(1);
  const [filterQ, setFilterQ] = useState("");
  const [filtered, setFiltered] = useState(false);
  const [showPreview, setShowPreview] = useState<null | "ledger" | "carry">(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState("");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerField, setLinkPickerField] = useState("");
  const [linkPickerTarget, setLinkPickerTarget] = useState("");
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [viewingArchived, setViewingArchived] = useState(false);

  const table = ws.selectedTable;
  const profile = ws.selectedProfileForTable || ws.selectedProfile;

  async function loadLast() {
    if (!profile || !table) return;
    setBusy(true); setError("");
    try {
      const last = await api.getLastRecord(profile, table);
      const row = last.row ?? last.data ?? last;
      const data: Record<string, string> = row?.data ?? row ?? {};
      const structure = await api.getTableStructure(profile, table).catch(() => ({ columns: [] }));
      const cols: any[] = structure.columns ?? [];
      const mapped: Field[] = cols
        .filter((c: any) => !["id", "deleted", "created_at", "row_revision"].includes(c.name))
        .map((c: any) => {
          const v = data[c.name] ?? "";
          return {
            name: c.name, label: c.name, value: v, displayValue: v, dataType: c.data_type ?? "text",
            editable: !c.generated && !c.read_only, linkTarget: "", diagnostic: "", diagnosticSeverity: "", details: `Type: ${c.data_type ?? "text"}`,
            modified: false, boolean: (c.data_type ?? "").toLowerCase().includes("bool"), date: c.data_type === "date", time: c.data_type === "time", datetime: (c.data_type ?? "").includes("instant"),
            carryRule: "", carryWritable: !c.generated,
          };
        });
      setFields(mapped);
      setRecordId(data.id ?? row?.id?.toString() ?? "");
      setRecordCount(last.count ?? mapped.length);
      setEditing(!data.id);
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  useEffect(() => { if (table) loadLast(); else nav("/tables"); }, [table, profile]);

  const activeField = fields[active];

  function updateField(name: string, value: string) {
    setFields((prev) => prev.map((f) => f.name === name ? { ...f, value, displayValue: value, modified: true } : f));
    setDirty(true);
  }

  async function save() {
    if (!profile || !table) return;
    setBusy(true);
    try {
      const data: Record<string, string> = Object.fromEntries(fields.map((f) => [f.name, f.value]));
      if (recordId) await api.updateRecord(profile, table, Number(recordId), data, 0);
      else await api.createRecord(profile, table, data);
      setDirty(false); setEditing(false); await loadLast();
      ui.setStatus("Saved");
    } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  async function del() {
    if (!recordId) return;
    setBusy(true);
    try { await api.deleteRecord(profile, table, Number(recordId), 0); setConfirmDelete(false); await loadLast(); } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  async function archive() {
    if (!recordId) return;
    setBusy(true);
    try { await api.archiveRecord(profile, table, Number(recordId)); setConfirmArchive(false); setViewingArchived(true); ui.setStatus("Archived"); } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
  }

  if (!table) return <div className="p-6 text-sm text-muted-foreground">No table selected. <Button variant="link" onClick={() => nav("/tables")}>Choose a table</Button></div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Button variant="ghost" size="sm" onClick={() => nav("/tables")}><ArrowLeft className="h-4 w-4" /> Tables</Button>
        <span>/</span><span className="truncate">{table}</span>
        <div className="ml-auto flex gap-2">
          {filtered && <Badge variant="secondary">FILTERED</Badge>}
          {dirty && <Badge variant="warning">UNSAVED DRAFT</Badge>}
          {busy && <Badge>Working…</Badge>}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div>
              <CardTitle className="text-xl">{table}</CardTitle>
              <p className="text-xs text-muted-foreground">{editing ? "Editing record" : "Record details"}</p>
            </div>
            <div className="text-right">
              <div className="text-sm font-semibold">{recordId ? `Record #${recordId}` : "New entry"} <span className="font-normal text-muted-foreground">· {recordPos} of {recordCount || "—"}</span></div>
              <div className="text-xs text-muted-foreground">{recordCount === 0 ? "No saved rows" : `${recordCount} rows`}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
              if (!profile || !table || !recordId) return;
              setBusy(true);
              try {
                const r = await api.getAdjacentRecord(profile, table, Number(recordId), -1);
                const data = r.row?.data ?? r.data ?? {};
                setRecordId(data.id ?? ""); setFields((prev) => prev.map((f) => ({ ...f, value: data[f.name] ?? "", displayValue: data[f.name] ?? "" })));
              } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
            }}><ArrowLeft className="h-4 w-4" /> Previous</Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
              if (!profile || !table || !recordId) return;
              setBusy(true);
              try {
                const r = await api.getAdjacentRecord(profile, table, Number(recordId), 1);
                const data = r.row?.data ?? r.data ?? {};
                setRecordId(data.id ?? ""); setFields((prev) => prev.map((f) => ({ ...f, value: data[f.name] ?? "", displayValue: data[f.name] ?? "" })));
              } catch (e: any) { setError(String(e)); } finally { setBusy(false); }
            }}>Next <ArrowRight className="h-4 w-4" /></Button>
            <Button variant="ghost" size="sm" onClick={() => setToolsOpen((v) => !v)}>{toolsOpen ? "Hide actions" : "More actions…"}</Button>
            <div className="ml-auto flex gap-2">
              {!editing ? <><Button size="sm" disabled={busy} onClick={() => setEditing(true)}>Edit record</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => { setEditing(true); setDirty(false); }}>New record</Button></> :
                <><Button size="sm" variant="outline" disabled={busy} onClick={() => { setEditing(false); setDirty(false); loadLast(); }}>{dirty ? "Discard changes" : "Cancel"}</Button><Button size="sm" disabled={busy} onClick={save}>Save</Button><Button size="sm" variant="secondary" disabled={busy} onClick={save}>Save & next</Button></>}
            </div>
          </div>
          {toolsOpen && (
            <div className="rounded-lg border bg-muted/30 p-3 space-y-3 mt-3">
              <div className="flex gap-2">
                <Input value={filterQ} onChange={(e) => setFilterQ(e.target.value)} placeholder="Filter records in this table" className="flex-1" onKeyDown={(e) => e.key === "Enter" && setFiltered(!!filterQ)} />
                <Button size="sm" disabled={!filterQ || busy} onClick={() => setFiltered(true)}>Filter</Button>
                {filtered && <Button size="sm" variant="ghost" onClick={() => { setFiltered(false); setFilterQ(""); }}>Clear filter</Button>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setShowPreview("ledger")}>Ledger preview</Button>
                <Button size="sm" variant="outline" onClick={() => setShowPreview("carry")}>New-row carry preview</Button>
                <Button size="sm" variant="outline" onClick={() => setWorkspacePickerOpen(true)}>Browse rows…</Button>
                <Button size="sm" variant="outline" onClick={() => setWorkspacePickerOpen(true)}>Workspace search…</Button>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" disabled={busy || !recordId || confirmArchive} onClick={() => setConfirmArchive(true)}>Archive version</Button>
                  <Button size="sm" variant="destructive" disabled={busy || !recordId || confirmDelete} onClick={() => setConfirmDelete(true)}>Delete record</Button>
                </div>
              </div>
            </div>
          )}
        </CardHeader>
      </Card>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      {confirmDelete && (
        <Alert variant="destructive" className="flex items-center justify-between">
          <div><AlertTitle>Delete record #{recordId} permanently?</AlertTitle><AlertDescription>This cannot be undone.</AlertDescription></div>
          <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>Keep record</Button><Button variant="destructive" size="sm" disabled={busy} onClick={del}>Delete permanently</Button></div>
        </Alert>
      )}
      {confirmArchive && (
        <Alert variant="warning" className="flex items-center justify-between">
          <div><AlertTitle>Archive the current version of record #{recordId}?</AlertTitle></div>
          <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setConfirmArchive(false)}>Cancel</Button><Button size="sm" disabled={busy} onClick={archive}>Archive version</Button></div>
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1.85fr] gap-3">
        <Card className="h-fit">
          <CardHeader className="py-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-muted-foreground">FORM FIELDS</span>
              <span className="text-xs text-muted-foreground">{fields.length} fields</span>
            </div>
          </CardHeader>
          <Separator />
          {fields.length === 0 ? <CardContent className="py-10 text-center text-sm text-muted-foreground">{busy ? "Loading record…" : "No fields to display"}</CardContent> : (
            <CardContent className="p-3 space-y-3">
              {activeField && (
                <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
                  <div className="flex items-center gap-2">
                    <Badge variant={editing ? "default" : "secondary"}>{editing ? "EDIT" : "VIEW"}</Badge>
                    <span className="font-semibold text-sm">{activeField.label}</span>
                    <span className="text-xs text-muted-foreground">{activeField.dataType}</span>
                    {activeField.modified && <Badge variant="warning" className="ml-auto">MODIFIED</Badge>}
                  </div>
                  {editing && activeField.editable && !activeField.boolean ? (
                    activeField.dataType.toLowerCase().includes("text") && activeField.label.length > 20 ? (
                      <Textarea value={activeField.value} onChange={(e) => updateField(activeField.name, e.target.value)} placeholder={`Enter ${activeField.label}`} />
                    ) : (
                      <Input value={activeField.value} onChange={(e) => updateField(activeField.name, e.target.value)} placeholder={activeField.boolean ? "" : `Enter ${activeField.label}`} type={activeField.dataType.toLowerCase().includes("decimal") || activeField.dataType.toLowerCase().includes("numeric") ? "number" : activeField.dataType.toLowerCase().includes("password") ? "password" : "text"} />
                    )
                  ) : editing && activeField.boolean ? (
                    <div className="flex gap-2">
                      <Button size="sm" variant={activeField.value === "true" ? "default" : "outline"} onClick={() => updateField(activeField.name, "true")}>Yes</Button>
                      <Button size="sm" variant={activeField.value === "false" ? "default" : "outline"} onClick={() => updateField(activeField.name, "false")}>No</Button>
                      <Button size="sm" variant="ghost" onClick={() => updateField(activeField.name, "")}>Not set</Button>
                    </div>
                  ) : (
                    <div className="text-sm break-words">{activeField.displayValue || "—"}</div>
                  )}
                  {activeField.diagnostic && (
                    <div className={`flex gap-2 text-xs ${activeField.diagnosticSeverity === "warning" ? "text-amber-600" : "text-destructive"}`}>
                      {activeField.diagnosticSeverity === "warning" ? <TriangleAlert className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />} {activeField.diagnostic}
                    </div>
                  )}
                  {activeField.details && <div className="text-xs text-muted-foreground">{activeField.details}</div>}
                  <div className="flex flex-wrap gap-2">
                    {activeField.carryWritable && <Button variant="outline" size="sm" onClick={() => updateField(activeField.name, activeField.carryRule)}>Carry: {activeField.carryRule || "none"}</Button>}
                    {activeField.linkTarget && <Button variant="outline" size="sm" onClick={() => { setLinkPickerField(activeField.name); setLinkPickerTarget(activeField.linkTarget); setLinkPickerOpen(true); }}>Choose related…</Button>}
                    {activeField.linkTarget && <Button variant="outline" size="sm" onClick={async () => {
                      if (!activeField.value) { setLinkPickerField(activeField.name); setLinkPickerTarget(activeField.linkTarget); setLinkPickerOpen(true); return; }
                      // open related record
                      try {
                        const r: any = await api.getRecord(profile, activeField.linkTarget, Number(activeField.value));
                        const data = r.row?.data ?? r.data ?? {};
                        ws.setSelectedTable(activeField.linkTarget, profile);
                        // navigate via fields update
                        const cols: any[] = (await api.getTableStructure(profile, activeField.linkTarget).catch(() => ({ columns: [] } as any))).columns ?? [];
                        setFields(cols.filter((c: any) => !["id","deleted","created_at","row_revision"].includes(c.name)).map((c: any) => ({ name: c.name, label: c.name, value: data[c.name] ?? "", displayValue: data[c.name] ?? "", dataType: c.data_type ?? "text", editable: !c.generated && !c.read_only, linkTarget: "", diagnostic: "", diagnosticSeverity: "", details: "", modified: false, boolean: (c.data_type ?? "").includes("bool"), date: c.data_type==="date", time: c.data_type==="time", datetime: (c.data_type ?? "").includes("instant"), carryRule: "", carryWritable: false })));
                        setRecordId(String(data.id ?? activeField.value));
                        setViewingArchived(false);
                      } catch (e: any) { setError(String(e)); }
                    }}>{activeField.value ? "Open related" : "New related"}</Button>}
                  </div>
                </div>
              )}
            </CardContent>
          )}
        </Card>

        <Card className="min-h-[320px]">
          <CardHeader className="py-3 bg-muted/30">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-muted-foreground">ALL FIELDS</span>
              <span className="text-xs text-muted-foreground">Click a row to edit</span>
            </div>
          </CardHeader>
          <Separator />
          <ScrollArea className="h-[420px]">
            <div className="divide-y">
              {fields.map((f, i) => (
                <button key={f.name} onClick={() => setActive(i)} className={`flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent ${i === active ? "bg-accent" : i % 2 === 0 ? "bg-card" : "bg-muted/20"}`}>
                  {i === active ? <Focus className="h-4 w-4 text-primary shrink-0" /> : <span className="w-4 shrink-0" />}
                  <div className="w-[190px] shrink-0">
                    <div className={`text-xs font-semibold truncate ${i === active ? "text-primary" : ""}`}>{f.label}</div>
                    <div className="text-[10px] text-muted-foreground truncate">{f.dataType}</div>
                  </div>
                  <div className="flex-1 truncate text-sm">{f.displayValue || "—"}</div>
                  {f.modified && <Badge variant="warning" className="shrink-0">MODIFIED</Badge>}
                  {f.diagnostic && (f.diagnosticSeverity === "warning" ? <TriangleAlert className="h-3 w-3 text-amber-500" /> : <CircleAlert className="h-3 w-3 text-destructive" />)}
                  {i === active && <div className="h-full w-1 self-stretch bg-primary rounded-full" />}
                </button>
              ))}
            </div>
          </ScrollArea>
        </Card>
      </div>

      <Dialog open={!!showPreview} onOpenChange={(o) => !o && setShowPreview(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{showPreview === "ledger" ? "Ledger preview" : "New-row carry preview"}</DialogTitle>
            <DialogDescription>{showPreview === "ledger" ? "How this record posts to the ledger." : "What the next new row will carry over."}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border p-4 text-sm text-muted-foreground">Preview content loaded from the server for {table}.</div>
          <DialogFooter><Button onClick={() => setShowPreview(null)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <LinkPicker open={linkPickerOpen} onOpenChange={setLinkPickerOpen} fieldName={linkPickerField} targetTable={linkPickerTarget} onSelect={(id) => updateField(linkPickerField, id)} />
      <WorkspacePicker open={workspacePickerOpen} onOpenChange={setWorkspacePickerOpen} onSelect={(p, t, id) => {
        ws.setSelectedTable(t, p);
        api.getRecord(p, t, id).then((r: any) => {
          const data = r.row?.data ?? r.data ?? {};
          setRecordId(String(data.id ?? id));
        }).catch((e: any) => setError(String(e)));
      }} />

      {viewingArchived && <Alert variant="warning"><AlertDescription>Archived version · read only</AlertDescription></Alert>}
    </div>
  );
}
