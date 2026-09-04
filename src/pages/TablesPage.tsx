import { translate as tr, translateError } from "@/i18n";
import { useEffect, useRef, useState } from "react";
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
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import {
  effectiveTableSetup,
  isCarryEligibleColumn,
  resolveProfileAlias,
  type EffectiveSetupColumn,
  type EffectiveTableSetup,
  type SetupSourceState,
} from "@/lib/forms/effectiveTableSetup";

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

function tableProfile(table: any, fallback: string) {
  return resolveProfileAlias(table, fallback);
}

function profileMetadataError(name: string, resolution: ReturnType<typeof resolveProfileAlias>) {
  const fields = resolution.conflict ? tr("table-profile-alias-conflict") : tr("table-profile-metadata-invalid");
  return tr("ui-cannot-open-name-malformed-table-metadata-fields", { name: name, fields: fields });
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

function availableLabel(value: string | boolean | null | undefined, empty = tr("ui-not-configured")) {
  if (value === undefined) return tr("ui-unavailable");
  if (value === null || value === "") return empty;
  if (typeof value === "boolean") return value ? tr("common-yes") : tr("common-no");
  return value;
}

function sourceProblem(label: string, state: SetupSourceState | "none") {
  if (state === "available" || state === "none") return null;
  if (state === "not-found") return tr("ui-label-selected-table-was-not-present", { label: label });
  return tr("ui-label-state", { label: label, state: setupStateLabel(state) });
}

function setupStateLabel(state: string) {
  if (state === "malformed") return tr("table-setup-state-malformed");
  if (state === "unavailable") return tr("ui-unavailable");
  return state;
}

function navigationModeLabel(mode: string) {
  if (mode === "id") return tr("table-navigation-mode-id");
  if (mode === "position") return tr("record-inspector-position");
  return mode;
}

function navigationSourceLabel(source: string) {
  if (source === "table override") return tr("gui-table-override");
  if (source === "global default") return tr("gui-global-default");
  return source;
}

function tableKindLabel(kind: string | undefined) {
  if (kind === "system") return tr("table-kind-system");
  if (kind === "user") return tr("table-kind-user");
  return availableLabel(kind);
}

function ColumnSetupCard({ column }: { column: EffectiveSetupColumn }) {
  const access = column.readOnly === undefined ? tr("ui-unavailable") : column.readOnly ? tr("gui-read-only") : tr("table-editable");
  return (
    <div className="rounded-md border bg-card p-3 text-xs space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-sm font-semibold break-all">{column.name}</span>
        {column.quantityLedger === true && (
          <Badge variant="secondary" className="text-[10px]">{tr("column-flag-quantity-ledger")}</Badge>
        )}
        {column.generated === true && (
          <Badge variant="outline" className="text-[10px]">{tr("column-flag-generated")}</Badge>
        )}
        {column.hiddenFromForms === true && (
          <Badge variant="outline" className="text-[10px]">{tr("column-flag-hidden-from-forms")}</Badge>
        )}
        {column.carryRule && (
          <Badge variant="outline" className="text-[10px]">{tr("gui-carry-device-local")}</Badge>
        )}
      </div>
      <dl className="grid grid-cols-[minmax(88px,auto)_1fr] gap-x-2 gap-y-1 text-muted-foreground">
        <dt>{tr("gui-logical-type")}</dt>
        <dd className="font-medium text-foreground break-all">{availableLabel(column.logicalType)}</dd>
        <dt>{tr("gui-physical-sql")}</dt>
        <dd className="font-medium text-foreground break-all">{availableLabel(column.physicalType)}</dd>
        <dt>{tr("td-required")}</dt>
        <dd>{availableLabel(column.required)}</dd>
        <dt>{tr("gui-nullable")}</dt>
        <dd>{availableLabel(column.nullable)}</dd>
        <dt>{tr("td-tab-access")}</dt>
        <dd>{access}</dd>
        <dt>{tr("gui-generated")}</dt>
        <dd>{availableLabel(column.generated)}</dd>
        <dt>{tr("gui-generated-from")}</dt>
        <dd className="break-all">{availableLabel(column.generatedFrom)}</dd>
        <dt>{tr("td-quantity-ledger")}</dt>
        <dd>{availableLabel(column.quantityLedger)}</dd>
        <dt>{tr("td-currency")}</dt>
        <dd>{availableLabel(column.currency)}</dd>
        {column.linkTarget && (
          <>
            <dt>{tr("gui-link-target")}</dt>
            <dd className="font-medium text-foreground break-all">{column.linkTarget}</dd>
          </>
        )}
        {column.carryRule && (
          <>
            <dt>{tr("gui-carry-rule")}</dt>
            <dd>
              <span className="font-mono text-foreground">{column.carryRule}</span>
              {" — "}
              {describeFieldBehaviour(column.carryRule)}
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}

export default function TablesPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sharedProfile, setSharedProfile] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<{ name: string; profile: string } | null>(null);
  const [inspectSetup, setInspectSetup] = useState<EffectiveTableSetup | null>(null);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectError, setInspectError] = useState("");
  const catalogRequest = useRef(0);
  const inspectRequest = useRef(0);
  const settingsRequest = useRef(0);
  const settingsTargetRef = useRef<{ name: string; profile: string } | null>(null);
  const selectedProfileRef = useRef(ws.selectedProfile);
  selectedProfileRef.current = ws.selectedProfile;

  // per-table setup (carry) dialog — this is all you need; Record stays as setup studio
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTarget, setSettingsTarget] = useState<{ name: string; profile: string } | null>(null);
  const [settingsFields, setSettingsFields] = useState<TableSettingsField[]>([]);
  const [settingsRules, setSettingsRules] = useState<Record<string, FieldBehaviour>>({});
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState("");

  useEffect(() => {
    void api.getProfileTree().then((tree: any) => {
      const profiles = (tree.profiles ?? []).map((profile: any) => String(profile.name)).filter(Boolean);
      const shared = String(tree.shared_profile_name ?? tree.sharedProfileName ?? "");
      setSharedProfile(shared);
      ws.setProfiles(profiles);
      const scopes = [...new Set([shared, ...profiles].filter(Boolean))];
      if (!scopes.includes(useWorkspace.getState().selectedProfile)) {
        ws.setSelectedProfile(profiles[0] ?? shared);
      }
    }).catch((cause) => setError(translateError(cause)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    const request = ++catalogRequest.current;
    const profile = ws.selectedProfile;
    inspectRequest.current += 1;
    setSelected(null);
    setInspectSetup(null);
    setInspectError("");
    setInspectBusy(false);
    ws.setTables([]);
    if (!profile) {
      setLoading(false);
      setError("");
      return;
    }
    const isCurrent = () => request === catalogRequest.current && selectedProfileRef.current === profile;
    setLoading(true);
    setError("");
    try {
      const res = await api.getTableCatalog(profile);
      if (!isCurrent()) return;
      ws.setTables(res.tables ?? res ?? []);
    } catch (e: any) {
      if (!isCurrent()) return;
      ws.setTables([]);
      setError(translateError(e));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  useEffect(() => {
    settingsRequest.current += 1;
    settingsTargetRef.current = null;
    setSettingsOpen(false);
    setSettingsTarget(null);
    setSettingsFields([]);
    setSettingsRules({});
    setSettingsBusy(false);
    setSettingsError("");
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.selectedProfile]);

  async function inspect(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const lookupProfile = ws.selectedProfile;
    const profileResolution = tableProfile(table, lookupProfile);
    const request = ++inspectRequest.current;
    setSelected({ name, profile: profileResolution.profile });
    setInspectSetup(null);
    setInspectError("");
    if (profileResolution.conflict || profileResolution.malformed) {
      setInspectBusy(false);
      setInspectError(profileMetadataError(name, profileResolution));
      return;
    }
    const ownerProfile = profileResolution.profile;
    ws.setSelectedTable(name, ownerProfile);
    setInspectBusy(true);
    const [structure, details, navigation] = await Promise.allSettled([
      api.getTableStructure(ownerProfile, name),
      api.getProfileDetails(ownerProfile),
      api.getRecordNavigation(`${ownerProfile}/${name}`),
    ]);
    if (request !== inspectRequest.current || selectedProfileRef.current !== lookupProfile) return;
    setInspectSetup(effectiveTableSetup({
      tableName: name,
      selectedProfile: lookupProfile,
      structure: structure.status === "fulfilled" ? structure.value : undefined,
      profileDetails: details.status === "fulfilled" ? details.value : undefined,
      navigation: navigation.status === "fulfilled" ? navigation.value : undefined,
      carryRules: loadCarryRules(ownerProfile, name),
    }));
    setInspectBusy(false);
  }

  function openRecord(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const profileResolution = tableProfile(table, ws.selectedProfile);
    if (profileResolution.conflict || profileResolution.malformed) {
      setError(profileMetadataError(name, profileResolution));
      return;
    }
    const profile = profileResolution.profile;
    if (!confirmDiscardUnsavedChanges()) return;
    ws.setSelectedTable(name, profile);
    ws.openRecordBuffer(profile, name);
    nav("/record");
  }

  async function openSettings(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const lookupProfile = ws.selectedProfile;
    const profileResolution = tableProfile(table, lookupProfile);
    const profile = profileResolution.profile;
    const target = { name, profile };
    const request = ++settingsRequest.current;
    settingsTargetRef.current = target;
    const isCurrent = () => request === settingsRequest.current
      && settingsTargetRef.current?.name === name
      && settingsTargetRef.current?.profile === profile
      && selectedProfileRef.current === lookupProfile;
    setSettingsTarget(target);
    setSettingsOpen(true);
    setSettingsBusy(true);
    setSettingsError("");
    setSettingsFields([]);
    setSettingsRules(loadCarryRules(profile, name));
    if (profileResolution.conflict || profileResolution.malformed) {
      setSettingsBusy(false);
      setSettingsError(profileMetadataError(name, profileResolution));
      setSettingsFields([]);
      setSettingsRules({});
      return;
    }
    try {
      const [structure, details] = await Promise.allSettled([
        api.getTableStructure(profile, name),
        api.getProfileDetails(profile),
      ]);
      if (!isCurrent()) return;
      const setup = effectiveTableSetup({
        tableName: name,
        selectedProfile: lookupProfile,
        structure: structure.status === "fulfilled" ? structure.value : undefined,
        profileDetails: details.status === "fulfilled" ? details.value : undefined,
        carryRules: loadCarryRules(profile, name),
      });
      if (setup.sources.structure !== "available" || setup.sources.profileDetails !== "available") {
        const problems = [
          sourceProblem(tr("table-physical-structure"), setup.sources.structure),
          sourceProblem(tr("table-profile-metadata"), setup.sources.profileDetails),
        ].filter(Boolean).join("; ");
        setSettingsError(tr("dynamic-carry-settings-unavailable-because-table-metadata-is-in", { problems: problems }));
        setSettingsFields([]);
        setSettingsRules({});
        return;
      }
      const fields: TableSettingsField[] = setup.columns
        .filter((column) => !SYSTEM_COLS.has(column.name))
        .filter((column) => !(column.name === "segment" && column.logicalType?.toLowerCase().startsWith("link(")))
        .map((column) => {
          const isComputed = !isCarryEligibleColumn(column);
          return {
            name: column.name,
            dataType: column.physicalType ?? column.logicalType ?? tr("msg-type-unavailable"),
            isComputed,
            readOnly: isComputed,
          };
        });
      if (!isCurrent()) return;
      setSettingsFields(fields);
      // Reload and retain rules only for fields proven editable by normalized metadata.
      const ownerProfile = setup.ownerProfile ?? profile;
      const altRules = loadCarryRules(ownerProfile, name);
      const loadedRules = ownerProfile !== profile && Object.keys(altRules).length
        ? altRules
        : loadCarryRules(profile, name);
      const editable = new Set(fields.filter((field) => !field.isComputed).map((field) => field.name));
      setSettingsRules(Object.fromEntries(
        Object.entries(loadedRules).filter(([field]) => editable.has(field)),
      ));
    } catch (e: any) {
      if (isCurrent()) setSettingsError(translateError(e));
    } finally {
      if (isCurrent()) setSettingsBusy(false);
    }
  }

  function handleSettingsOpenChange(open: boolean) {
    setSettingsOpen(open);
    if (open) return;
    settingsRequest.current += 1;
    settingsTargetRef.current = null;
    setSettingsTarget(null);
    setSettingsFields([]);
    setSettingsRules({});
    setSettingsBusy(false);
    setSettingsError("");
  }

  function handleSaveSettings() {
    if (!settingsTarget || settingsBusy || settingsError) return;
    // persist under both selected profile and owner profile so Record picks it up regardless
    saveCarryRules(settingsTarget.profile, settingsTarget.name, settingsRules);
    handleSettingsOpenChange(false);
  }

  const filtered = (ws.tables as any[]).filter((t) => {
    const name = (t.name ?? t.table_name ?? "").toLowerCase();
    return !q || name.includes(q.toLowerCase());
  });

  const emptyProfiles = !ws.selectedProfile;
  const profileOptions = [...new Set([sharedProfile, ...ws.profiles].filter(Boolean))];
  const selectedProfileLabel = ws.selectedProfile === sharedProfile ? tr("admin-global-label") : ws.selectedProfile || "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Table2 className="h-6 w-6 text-primary" />
            {tr("admin-tables-heading")}
          </h1>
          <p className="flex flex-wrap items-baseline gap-x-1 text-sm text-muted-foreground">
            <span>{tr("msg-browse-tables-in")}</span>
            <span className="font-medium text-foreground">{selectedProfileLabel}</span>
            {!loading && (
              <span className="ml-1 text-xs">· {filtered.length} {tr("msg-table-s")}</span>
            )}
          </p>
        </div>
        <div className="ml-0 flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          <div className="w-full sm:w-48">
            <Label className="sr-only">{tr("analytics-profile")}</Label>
            <Select value={ws.selectedProfile} onValueChange={(v) => ws.setSelectedProfile(v)}>
              <SelectTrigger className="w-full min-w-0">
                <SelectValue placeholder={tr("gui-choose-profile")} />
              </SelectTrigger>
              <SelectContent>
                {profileOptions.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p === sharedProfile ? tr("admin-global-label") : p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" onClick={load} disabled={loading || emptyProfiles}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            {" "}
            {tr("gui-refresh")}
          </Button>
        </div>
      </div>

      {emptyProfiles && (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <Database className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">{tr("gui-no-workspace-selected")}</p>
            <p className="text-xs text-muted-foreground">
              {tr("gui-choose-a-profile-on-home-or-create-one-in-design")}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (confirmDiscardUnsavedChanges()) nav("/home");
              }}
            >
              {tr("app-go-home")}
            </Button>
          </CardContent>
        </Card>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="break-words whitespace-pre-wrap">{error}</AlertDescription>
        </Alert>
      )}

      {!emptyProfiles && (
        <Card>
          <CardHeader
            className="flex flex-col items-stretch gap-2 space-y-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <CardTitle className="text-base">{tr("gui-catalog")}</CardTitle>
              <CardDescription>
                {loading ? tr("msg-loading") : tr("dynamic-length-table-s", { length: filtered.length })}
                {q ? tr("dynamic-filtered-by-q", { q: q }) : ""}
              </CardDescription>
            </div>
            <div className="relative w-full max-w-none sm:max-w-xs">
              <SearchX
                className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none hidden"
              />
              <Input
                placeholder={tr("gui-filter-tables")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="w-full min-w-0"
              />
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
                <p className="text-sm font-medium">{tr("gui-no-tables-match")}</p>
                <p className="text-xs text-muted-foreground">
                  {q ? tr("dynamic-no-table-name-contains-q", { q: q }) : tr("msg-this-profile-has-no-tables-yet")}
                </p>
                {q ? (
                  <Button variant="ghost" size="sm" onClick={() => setQ("")}>{tr("gui-clear-filter")}</Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (confirmDiscardUnsavedChanges()) nav("/create-table");
                    }}
                  >
                    {tr("builder-create-table")}
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="space-y-2 md:hidden">
                  {filtered.map((t: any, i: number) => {
                    const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                    const profile = tableProfile(t, ws.selectedProfile).profile;
                    const isSystem = (t.table_kind ?? t.tableKind) === "system";
                    const isGlobal = !!t.global;
                    const isSelected = selected?.name === name && selected?.profile === profile;
                    return (
                      <div
                        key={`${profile}.${name}`}
                        className={`rounded-md border p-3 ${isSelected ? "bg-muted/60" : ""}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 font-medium">
                            <span className="break-all">{name}</span>
                            {isGlobal && (
                              <Badge variant="secondary" className="text-[10px]">{tr("gui-global")}</Badge>
                            )}
                            {isSystem && (
                              <Badge variant="outline" className="text-[10px]">
                                {tr("column-flag-system")}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 break-all text-xs text-muted-foreground">{profile}</p>
                        </div>
                        <div
                          className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-3"
                          aria-label={tr("table-actions-for", { table: name })}
                        >
                          <Button
                            className="w-full"
                            size="sm"
                            variant="ghost"
                            onClick={() => openSettings(t)}
                            title={tr("gui-configure-how-this-table-behaves-in-record-carry-rules")}
                          >
                            <Settings2 className="mr-1 h-3.5 w-3.5" />
                            {" "}
                            {tr("nav-settings")}
                          </Button>
                          <Button className="w-full" size="sm" variant="secondary" onClick={() => inspect(t)}>
                            <Eye className="mr-1 h-3 w-3" />
                            {tr("gui-inspect")}
                          </Button>
                          <Button className="w-full" size="sm" onClick={() => openRecord(t)}>
                            <ExternalLink className="mr-1 h-3 w-3" />
                            {tr("gui-open")}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden rounded-md border overflow-hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr("td-col-table")}</TableHead>
                        <TableHead>{tr("analytics-profile")}</TableHead>
                        <TableHead className="w-[300px] text-right">{tr("gui-actions")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((t: any, i: number) => {
                        const name = t.name ?? t.table_name ?? t.id ?? `table-${i}`;
                        const profile = tableProfile(t, ws.selectedProfile).profile;
                        const isSystem = (t.table_kind ?? t.tableKind) === "system";
                        const isGlobal = !!t.global;
                        const isSelected = selected?.name === name && selected?.profile === profile;
                        return (
                          <TableRow key={`${profile}.${name}`} className={isSelected ? "bg-muted/60" : ""}>
                            <TableCell className="break-all font-medium whitespace-normal">
                              <span className="flex flex-wrap items-center gap-2 break-all">
                                <span className="break-all">{name}</span>
                                {isGlobal && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    {tr("gui-global")}
                                  </Badge>
                                )}
                                {isSystem && (
                                  <Badge variant="outline" className="text-[10px]">
                                    {tr("column-flag-system")}
                                  </Badge>
                                )}
                              </span>
                            </TableCell>
                            <TableCell className="break-all text-muted-foreground text-xs whitespace-normal">
                              {profile}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openSettings(t)}
                                  title={tr("gui-configure-how-this-table-behaves-in-record-carry-rules")}
                                >
                                  <Settings2 className="mr-1 h-3.5 w-3.5" />
                                  {" "}
                                  {tr("nav-settings")}
                                </Button>
                                <Button size="sm" variant="secondary" onClick={() => inspect(t)}>
                                  <Eye className="mr-1 h-3 w-3" />
                                  {tr("gui-inspect")}
                                </Button>
                                <Button size="sm" onClick={() => openRecord(t)}>
                                  <ExternalLink className="mr-1 h-3 w-3" />
                                  {tr("gui-open")}
                                </Button>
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
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="flex min-w-0 items-center gap-2 font-semibold">
                    <Database className="h-4 w-4 shrink-0" />
                    {" "}
                    <span className="break-all">{selected.name}</span>
                  </h3>
                  <Badge variant="secondary" className="max-w-full break-all">{selected.profile}</Badge>
                  <div className="ml-0 flex flex-wrap gap-1.5 sm:ml-auto">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!inspectError}
                      onClick={() => openSettings({ name: selected.name, profile_name: selected.profile })}
                    >
                      <Settings2 className="mr-1 h-3 w-3" />
                      {" "}
                      {tr("nav-settings")}
                    </Button>
                    <Button
                      size="sm"
                      disabled={!!inspectError}
                      onClick={() => {
                        if (!confirmDiscardUnsavedChanges() || !selected) return;
                        ws.openRecordBuffer(selected.profile, selected.name);
                        nav("/record");
                      }}
                    >
                      {tr("gui-open-form")}
                    </Button>
                  </div>
                </div>
                {inspectError ? (
                  <Alert variant="destructive">
                    <AlertDescription className="break-words whitespace-pre-wrap text-xs">
                      {inspectError}
                    </AlertDescription>
                  </Alert>
                ) : inspectBusy ? (
                  <div className="space-y-2" aria-label={tr("table-loading-setup", { table: selected.name })}>
                    <Skeleton className="h-16 w-full" />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Skeleton className="h-28 w-full" />
                      <Skeleton className="h-28 w-full" />
                    </div>
                  </div>
                ) : inspectSetup ? (
                  <div className="space-y-4 text-xs">
                    <div>
                      <h4 className="font-semibold">{tr("gui-effective-table-setup")}</h4>
                      <p className="text-muted-foreground">
                        {tr("gui-read-only-summary-for-lookup-scope")}
                        <span className="font-medium text-foreground">{inspectSetup.selectedProfile}</span>
                        {tr("gui-device-carry-rules-are-local-to-this-client-and-are-not")}
                      </p>
                    </div>

                    {(() => {
                      const problems = [
                        sourceProblem(tr("table-physical-structure"), inspectSetup.sources.structure),
                        sourceProblem(tr("table-profile-metadata"), inspectSetup.sources.profileDetails),
                        sourceProblem(tr("table-device-local-carry-rules"), inspectSetup.sources.carryRules),
                      ].filter(Boolean);
                      if (inspectSetup.navigation.state !== "available") problems.push(tr("table-navigation-metadata-state", { state: inspectSetup.navigation.state }));
                      return problems.length > 0 ? (
                        <Alert>
                          <AlertDescription className="text-xs">
                            {tr("msg-some-setup-is-unavailable")}
                            {problems.join(" · ")}
                            .
                          </AlertDescription>
                        </Alert>
                      ) : null;
                    })()}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      <section className="rounded-md border bg-card p-3 space-y-1">
                        <h5 className="font-medium">{tr("gui-table-and-ownership")}</h5>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-muted-foreground">
                          <dt>{tr("roles-th-kind")}</dt>
                          <dd className="text-foreground">{tableKindLabel(inspectSetup.tableKind)}</dd>
                          <dt>{tr("admin-global-label")}</dt>
                          <dd className="text-foreground">{availableLabel(inspectSetup.global)}</dd>
                          <dt>{tr("gui-actual-owner")}</dt>
                          <dd className="text-foreground break-all">
                            {availableLabel(inspectSetup.ownerProfile)}
                          </dd>
                          <dt>{tr("gui-lookup-scope")}</dt>
                          <dd className="text-foreground break-all">{inspectSetup.selectedProfile}</dd>
                        </dl>
                        {inspectSetup.global === true && !inspectSetup.ownerProfile && (
                          <p className="text-muted-foreground">
                            {tr("gui-owner-unavailable-the-lookup-scope-is-not-assumed-to-ow")}
                          </p>
                        )}
                      </section>

                      <section className="rounded-md border bg-card p-3 space-y-1">
                        <h5 className="font-medium">{tr("gui-row-display")}</h5>
                        {inspectSetup.rowDisplayColumns === undefined ? (
                          <p className="text-muted-foreground">
                            {tr("gui-unavailable-profile-metadata-did-not-supply-a-valid-lis")}
                          </p>
                        ) : inspectSetup.rowDisplayColumns.length === 0 ? (
                          <p className="text-muted-foreground">
                            {tr("gui-no-row-display-columns-configured")}
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {inspectSetup.rowDisplayColumns.map((name, index) => (
                              <Badge
                                key={`${name}-${index}`}
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {name}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </section>

                      <section
                        className="rounded-md border bg-card p-3 space-y-1 sm:col-span-2 lg:col-span-1"
                      >
                        <h5 className="font-medium">{tr("gui-record-navigation")}</h5>
                        {inspectSetup.navigation.state === "available" ? (
                          <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-muted-foreground">
                            <dt>{tr("gui-global-default")}</dt>
                            <dd className="font-medium text-foreground">
                              {navigationModeLabel(inspectSetup.navigation.globalMode)}
                            </dd>
                            <dt>{tr("gui-table-override")}</dt>
                            <dd className="font-medium text-foreground">
                              {inspectSetup.navigation.tableOverride ? navigationModeLabel(inspectSetup.navigation.tableOverride) : tr("msg-inherit")}
                            </dd>
                            <dt>{tr("gui-effective")}</dt>
                            <dd className="font-medium text-foreground">
                              {navigationModeLabel(inspectSetup.navigation.effectiveMode)}
                            </dd>
                            <dt>{tr("builder-preview-th-source")}</dt>
                            <dd className="font-medium text-foreground">
                              {navigationSourceLabel(inspectSetup.navigation.source)}
                            </dd>
                          </dl>
                        ) : (
                          <p className="text-muted-foreground">
                            {tr("msg-unavailable-navigation-metadata-was", { state: setupStateLabel(inspectSetup.navigation.state) })}
                          </p>
                        )}
                      </section>
                    </div>

                    <section className="space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h5 className="font-medium">
                          {tr("msg-effective-columns")}
                          {inspectSetup.columns.length}
                        </h5>
                        <span className="text-muted-foreground">
                          {tr("gui-physical-order-then-logical-only-fields")}
                        </span>
                      </div>
                      {inspectSetup.columns.length === 0 ? (
                        <div
                          className="rounded-md border border-dashed p-4 text-center text-muted-foreground"
                        >
                          {tr("gui-no-valid-column-metadata-is-available-for-this-table")}
                        </div>
                      ) : (
                        <ScrollArea className="max-h-[520px] pr-2">
                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {inspectSetup.columns.map((column) => <ColumnSetupCard key={column.name} column={column} />)}
                          </div>
                        </ScrollArea>
                      )}
                    </section>

                    {inspectSetup.columns.length > 0 && (
                      <details className="rounded-md border bg-card px-3 py-2">
                        <summary className="cursor-pointer font-medium">
                          {tr("gui-compact-column-list")}
                        </summary>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {inspectSetup.columns.map((column) => (
                            <Badge key={column.name} variant="outline" className="font-mono text-[11px]">
                              {column.name}
                              {" · "}
                              {column.physicalType ?? column.logicalType ?? tr("msg-type-unavailable")}
                              {column.readOnly === true && tr("msg-read-only-2")}
                              {column.generated === true && tr("msg-generated")}
                            </Badge>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {tr("gui-effective-setup-is-unavailable-for-the-selected-table")}
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={settingsOpen} onOpenChange={handleSettingsOpenChange}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex min-w-0 flex-wrap items-center gap-2 break-all">
              <Settings2 className="h-4 w-4 shrink-0" />
              {" "}
              {tr("msg-table-setup")}
              {settingsTarget ? tr("dynamic-profile-name", { profile: settingsTarget.profile, name: settingsTarget.name }) : ""}
            </DialogTitle>
            <DialogDescription>
              {tr("msg-set-up-how-this-table-behaves-while-working-with-it-car")}
              <code className="text-xs">{tr("gui-carry")}</code>
              {" "}
              {tr("msg-in-the-tui-and-the-per-field-carry-on-record-record-sta")}
            </DialogDescription>
          </DialogHeader>
          <Separator />
          {settingsError ? (
            <Alert variant="destructive">
              <AlertDescription className="break-words whitespace-pre-wrap text-xs">
                {settingsError}
              </AlertDescription>
            </Alert>
          ) : settingsBusy ? (
            <div className="space-y-2 py-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-2/3" />
            </div>
          ) : settingsFields.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {tr("gui-no-configurable-fields-for-this-table")}
            </div>
          ) : (
            <ScrollArea className="flex-1 min-h-0 pr-2">
              <div className="space-y-3">
                <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{tr("gui-how-carry-works")}</span>
                  {" "}
                  {tr("msg-unset-nothing-copy-last-saved-row-sticky-last-typed-val")}
                </div>
                <div className="grid gap-2">
                  {settingsFields.map((f) => {
                    const val = (settingsRules[f.name] ?? "unset") as FieldBehaviour;
                    return (
                      <div
                        key={f.name}
                        className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 ${f.isComputed ? "bg-muted/20 opacity-80" : "bg-card"}`}
                      >
                        <div className="min-w-0 basis-full flex-1 sm:min-w-[160px] sm:basis-auto">
                          <div className="text-sm font-medium truncate">
                            {f.name}
                            {f.isComputed && (
                              <span className="ml-2 text-[10px] font-normal text-muted-foreground">
                                {tr("gui-auto-not-carried")}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {f.dataType}
                            {f.isComputed ? tr("msg-read-only-2") : ""}
                            {" · "}
                            {describeFieldBehaviour((val as FieldBehaviour) ?? "unset")}
                          </div>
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
                          <SelectTrigger className="h-8 w-full min-w-0 sm:w-[160px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ALL_BEHAVIOURS.map((b) => (
                              <SelectItem key={b} value={b}>{b} — {describeFieldBehaviour(b)}</SelectItem>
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
              <RotateCcw className="mr-1 h-3 w-3" />
              {" "}
              {tr("users-reset")}
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => handleSettingsOpenChange(false)}>
                {tr("common-cancel")}
              </Button>
              <Button size="sm" onClick={handleSaveSettings} disabled={settingsBusy || !!settingsError}>
                <Save className="mr-1 h-3 w-3" />
                {" "}
                {tr("msg-save-setup")}
              </Button>
            </div>
          </div>
          <p className="break-all text-center text-xs text-muted-foreground">
            {tr("msg-stored-locally-as")}
            <code className="text-[11px]">{tr("msg-form-nav")}{"{profile}"}/{"{table}"} </code>
            {" "}
            {tr("msg-same-key-record-reads-changes-apply-next-time-record-op")}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
