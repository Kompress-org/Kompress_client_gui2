import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Table2, Database, SearchX, RefreshCw, Eye, ExternalLink, Settings2, Save, RotateCcw } from "lucide-react";
import type { FieldBehaviour } from "@/lib/forms/behaviour";
import { describeFieldBehaviour } from "@/lib/forms/behaviour";

type TableSettingsField = {
  name: string;
  dataType: string;
  isComputed: boolean;
  readOnly?: boolean;
};

const SYSTEM_COLS = new Set(["id", "deleted", "created_at", "row_revision"]);
const ALL_BEHAVIOURS: FieldBehaviour[] = ["unset", "copy", "sticky", "+1", "today", "clear"];

function storageKey(profile: string, table: string) {
  return `form_nav:${profile}/${table}`;
}
function loadCarryRules(profile: string, table: string): Record<string, FieldBehaviour> {
  try {
    const raw = localStorage.getItem(storageKey(profile, table));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, FieldBehaviour>;
  } catch {}
  return {};
}
function saveCarryRules(profile: string, table: string, rules: Record<string, FieldBehaviour>) {
  try {
    const filtered: Record<string, string> = {};
    for (const [k, v] of Object.entries(rules)) if (v && v !== "unset") filtered[k] = v;
    if (Object.keys(filtered).length === 0) localStorage.removeItem(storageKey(profile, table));
    else localStorage.setItem(storageKey(profile, table), JSON.stringify(filtered));
  } catch {}
}

export default function TablesPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<{ name: string; profile: string } | null>(null);
  const [columns, setColumns] = useState<any[]>([]);
  const [inspectBusy, setInspectBusy] = useState(false);

  // per-table setup (carry) dialog — this is all you need; Record stays as setup studio
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTarget, setSettingsTarget] = useState<{ name: string; profile: string } | null>(null);
  const [settingsFields, setSettingsFields] = useState<TableSettingsField[]>([]);
  const [settingsRules, setSettingsRules] = useState<Record<string, FieldBehaviour>>({});
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState("");

  async function load() {
    if (!ws.selectedProfile) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.getTableCatalog(ws.selectedProfile);
      ws.setTables(res.tables ?? res ?? []);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.selectedProfile]);

  async function inspect(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profile = table.profile_name ?? ws.selectedProfile;
    ws.setSelectedTable(name, profile);
    setSelected({ name, profile });
    setInspectBusy(true);
    try {
      const s = await api.getTableStructure(profile, name);
      setColumns(s.columns ?? []);
    } catch {
      setColumns([]);
    } finally {
      setInspectBusy(false);
    }
  }

  function openRecord(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profile = table.profile_name ?? ws.selectedProfile;
    ws.setSelectedTable(name, profile);
    nav("/record");
  }

  async function openSettings(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profile = table.profile_name ?? ws.selectedProfile;
    setSettingsTarget({ name, profile });
    setSettingsOpen(true);
    setSettingsBusy(true);
    setSettingsError("");
    setSettingsFields([]);
    setSettingsRules(loadCarryRules(profile, name));
    try {
      const [structure, details] = await Promise.all([
        api.getTableStructure(profile, name).catch(() => ({ columns: [] }) as any),
        api.getProfileDetails(profile).catch(() => null as any),
      ]);
      const cols: any[] = structure.columns ?? structure.table_structure?.columns ?? [];
      const tableDetail = (details?.tables ?? []).find((t: any) => t.name === name);
      const colBehaviors: Record<string, any> = tableDetail?.column_behaviors ?? tableDetail?.columnBehaviors ?? {};
      const currentTypes: Record<string, string> = {};
      for (const col of tableDetail?.columns ?? []) {
        if (col.name) currentTypes[col.name] = col.field_type ?? col.fieldType ?? "";
      }
      const projections = new Set<string>();
      for (const col of tableDetail?.columns ?? []) {
        const beh = colBehaviors[col.name];
        if (beh?.generated_from?.includes(".")) projections.add(col.name);
      }
      // try to keep parity with RecordPage filtering (skip system + projections + segment link)
      const quantityNames = new Set<string>(
        (tableDetail?.columns ?? cols ?? []).filter((c: any) => c.quantity_ledger ?? c.quantityLedger).map((c: any) => c.name),
      );
      const fields: TableSettingsField[] = [];
      for (const col of cols) {
        const cname = col.name;
        if (!cname || SYSTEM_COLS.has(cname)) continue;
        if (projections.has(cname)) continue;
        const logical = currentTypes[cname] ?? "";
        if (logical.toLowerCase().startsWith("link(") && cname === "segment") continue;
        // quantity-ledger / server-owned are not carry-writable but still show as read-only
        const isQuantity = quantityNames.has(cname);
        const isServerOwned = !!colBehaviors[cname]?.generated_from?.includes(".");
        const isComputed = !!col.read_only || !!col.generated || isQuantity || isServerOwned;
        fields.push({
          name: cname,
          dataType: col.data_type ?? col.dataType ?? logical ?? "text",
          isComputed,
          readOnly: isComputed,
        });
      }
      // also include columns that exist in profile detail but not yet in structure (fallback)
      if (fields.length === 0) {
        for (const col of tableDetail?.columns ?? []) {
          if (!col.name || SYSTEM_COLS.has(col.name)) continue;
          if (fields.some((f) => f.name === col.name)) continue;
          fields.push({ name: col.name, dataType: col.field_type ?? "text", isComputed: false });
        }
      }
      setSettingsFields(fields);
      // reload rules after fields known (in case key used ownerProfile variant)
      const ownerProfile = tableDetail?.profile_name ?? tableDetail?.profileName ?? profile;
      const altRules = loadCarryRules(ownerProfile, name);
      if (ownerProfile !== profile && Object.keys(altRules).length) setSettingsRules(altRules);
    } catch (e: any) {
      setSettingsError(String(e?.message ?? e));
    } finally {
      setSettingsBusy(false);
    }
  }

  function handleSaveSettings() {
    if (!settingsTarget) return;
    // persist under both selected profile and owner profile so Record picks it up regardless
    saveCarryRules(settingsTarget.profile, settingsTarget.name, settingsRules);
    setSettingsOpen(false);
  }

  const filtered = (ws.tables as any[]).filter((t) => {
    const name = (t.name ?? t.table_name ?? "").toLowerCase();
    return !q || name.includes(q.toLowerCase());
  });

  const emptyProfiles = !ws.selectedProfile;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Table2 className="h-6 w-6 text-primary" /> Tables</h1>
          <p className="text-sm text-muted-foreground">
            Browse tables in <span className="font-medium text-foreground">{ws.selectedProfile || "—"}</span>
            {filtered.length > 0 && <span className="ml-2 text-xs">· {filtered.length} table(s)</span>}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <div className="w-48">
            <Label className="sr-only">Profile</Label>
            <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
              <SelectTrigger><SelectValue placeholder="Choose profile" /></SelectTrigger>
              <SelectContent>{ws.profiles.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={load} disabled={loading || emptyProfiles}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {emptyProfiles && (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">No workspace selected</p>
            <p className="text-xs text-muted-foreground">Choose a profile on Home, or create one in Design.</p>
            <Button size="sm" variant="outline" onClick={() => nav("/home")}>Go to Home</Button>
          </CardContent>
        </Card>
      )}

      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}

      {!emptyProfiles && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 gap-2">
            <div>
              <CardTitle className="text-base">Catalog</CardTitle>
              <CardDescription>{loading ? "Loading…" : `${filtered.length} table(s)`}{q ? ` · filtered by "${q}"` : ""}</CardDescription>
            </div>
            <div className="relative max-w-xs w-full">
              <SearchX className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none hidden" />
              <Input placeholder="Filter tables…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <SearchX className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium">No tables match</p>
                <p className="text-xs text-muted-foreground">{q ? `No table name contains "${q}".` : "This profile has no tables yet."}</p>
                {q ? <Button variant="ghost" size="sm" onClick={() => setQ("")}>Clear filter</Button> : <Button variant="outline" size="sm" onClick={() => nav("/create-table")}>Create table</Button>}
              </div>
            ) : (
              <>
                <div className="space-y-2 md:hidden">
                {filtered.map((t: any, i: number) => {
                  const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                  const profile = t.profile_name ?? ws.selectedProfile;
                  const isSystem = (t.table_kind ?? t.tableKind) === "system";
                  const isGlobal = !!t.global;
                  const isSelected = selected?.name === name && selected?.profile === profile;
                  return (
                    <div key={`${profile}.${name}`} className={`rounded-md border p-3 ${isSelected ? "bg-muted/60" : ""}`}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 font-medium">
                          <span className="break-all">{name}</span>
                          {isGlobal && <Badge variant="secondary" className="text-[10px]">global</Badge>}
                          {isSystem && <Badge variant="outline" className="text-[10px]">system</Badge>}
                        </div>
                        <p className="mt-1 break-all text-xs text-muted-foreground">{profile}</p>
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-3" aria-label={`Actions for ${name}`}>
                        <Button className="w-full" size="sm" variant="ghost" onClick={() => openSettings(t)} title="Configure how this table behaves in Record (carry rules)">
                          <Settings2 className="mr-1 h-3.5 w-3.5" /> Settings
                        </Button>
                        <Button className="w-full" size="sm" variant="secondary" onClick={() => inspect(t)}><Eye className="mr-1 h-3 w-3" /> Inspect</Button>
                        <Button className="w-full" size="sm" onClick={() => openRecord(t)}><ExternalLink className="mr-1 h-3 w-3" /> Open</Button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="hidden rounded-md border overflow-hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Table</TableHead><TableHead>Profile</TableHead><TableHead className="w-[300px] text-right">Actions</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((t: any, i: number) => {
                      const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                      const profile = t.profile_name ?? ws.selectedProfile;
                      const isSystem = (t.table_kind ?? t.tableKind) === "system";
                      const isGlobal = !!t.global;
                      const isSelected = selected?.name === name && selected?.profile === profile;
                      return (
                        <TableRow key={`${profile}.${name}`} className={isSelected ? "bg-muted/60" : ""}>
                          <TableCell className="font-medium">
                            <span className="flex items-center gap-2">
                              {name}
                              {isGlobal && <Badge variant="secondary" className="text-[10px]">global</Badge>}
                              {isSystem && <Badge variant="outline" className="text-[10px]">system</Badge>}
                            </span>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs">{profile}</TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button size="sm" variant="ghost" onClick={() => openSettings(t)} title="Configure how this table behaves in Record (carry rules)">
                                <Settings2 className="mr-1 h-3.5 w-3.5" /> Settings
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => inspect(t)}><Eye className="mr-1 h-3 w-3" /> Inspect</Button>
                              <Button size="sm" onClick={() => openRecord(t)}><ExternalLink className="mr-1 h-3 w-3" /> Open</Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                </div>
              </>
            )}

            {selected && (
              <div className="mt-4 rounded-lg border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold flex items-center gap-2"><Database className="h-4 w-4" /> {selected.name}</h3>
                  <Badge variant="secondary">{selected.profile}</Badge>
                  <div className="ml-auto flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => openSettings({ name: selected.name, profile_name: selected.profile })}>
                      <Settings2 className="mr-1 h-3 w-3" /> Settings
                    </Button>
                    <Button size="sm" onClick={() => nav("/record")}>Open form</Button>
                  </div>
                </div>
                {inspectBusy ? (
                  <div className="space-y-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></div>
                ) : columns.length > 0 ? (
                  <div className="text-xs space-y-2">
                    <div className="font-medium">Columns · {columns.length}</div>
                    <ScrollArea className="max-h-[160px]">
                      <div className="flex flex-wrap gap-1 pr-2">
                        {columns.map((c: any) => (
                          <Badge key={c.name} variant="outline" className="font-mono text-[11px]">
                            {c.name} · {c.data_type ?? c.dataType ?? "text"}
                            {c.read_only && " · read-only"}
                            {c.generated && " · generated"}
                          </Badge>
                        ))}
                      </div>
                    </ScrollArea>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No column details available.</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4" /> Table setup · {settingsTarget ? `${settingsTarget.profile}/${settingsTarget.name}` : ""}
            </DialogTitle>
            <DialogDescription>
              Set up how this table behaves while working with it. Carry rules control what a new row brings in — same as <code className="text-xs">:carry</code> in the TUI and the per-field Carry on Record. Record stays as the setup studio.
            </DialogDescription>
          </DialogHeader>
          <Separator />
          {settingsError && (
            <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap text-xs">{settingsError}</AlertDescription></Alert>
          )}
          {settingsBusy ? (
            <div className="space-y-2 py-4"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-2/3" /></div>
          ) : settingsFields.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">No configurable fields for this table.</div>
          ) : (
            <ScrollArea className="flex-1 min-h-0 pr-2">
              <div className="space-y-3">
                <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">How carry works:</span> unset = nothing · copy = last saved row · sticky = last typed value · +1 = trailing number +1 · today = today’s date · clear = empty even with a default.
                </div>
                <div className="grid gap-2">
                  {settingsFields.map((f) => {
                    const val = (settingsRules[f.name] ?? "unset") as FieldBehaviour;
                    return (
                      <div key={f.name} className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 ${f.isComputed ? "bg-muted/20 opacity-80" : "bg-card"}`}>
                        <div className="min-w-[160px] flex-1">
                          <div className="text-sm font-medium truncate">
                            {f.name}
                            {f.isComputed && <span className="ml-2 text-[10px] font-normal text-muted-foreground">[auto · not carried]</span>}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">{f.dataType}{f.isComputed ? " · read-only" : ""} · {describeFieldBehaviour((val as FieldBehaviour) ?? "unset")}</div>
                        </div>
                        <Select
                          value={val}
                          onValueChange={(v) => {
                            const next = { ...settingsRules };
                            if (v === "unset") delete (next as any)[f.name];
                            else (next as any)[f.name] = v as FieldBehaviour;
                            setSettingsRules(next);
                          }}
                          disabled={!!f.isComputed}
                        >
                          <SelectTrigger className="w-[160px] h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {ALL_BEHAVIOURS.map((b) => (
                              <SelectItem key={b} value={b}>{b} — {b === "unset" ? "nothing" : b}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })}
                </div>
              </div>
            </ScrollArea>
          )}
          <Separator />
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="outline" size="sm" onClick={() => setSettingsRules({})}>
              <RotateCcw className="mr-1 h-3 w-3" /> Reset
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setSettingsOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handleSaveSettings} disabled={settingsBusy}>
                <Save className="mr-1 h-3 w-3" /> Save setup
              </Button>
            </div>
          </div>
          <p className="text-center text-xs text-muted-foreground">
            Stored locally as <code className="text-[11px]">form_nav:{"{profile}"}/{"{table}"} </code> — same key Record reads. Changes apply next time Record opens that table.
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
