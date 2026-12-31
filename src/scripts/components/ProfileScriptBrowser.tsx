import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Code2, Pencil, Plus, Search, SearchX, Table2 } from "lucide-react";
import { scriptsApi } from "@/scripts/api";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Toolbar, ToolbarField, ToolbarGroup } from "@/shared/layout/Toolbar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { translate as tr, translateError } from "@/i18n";
import { formScriptsFromResponse, type FormTableScript } from "@/records/lib/scripts";
import { tableProfile, profileMetadataError } from "@/tables/lib/tableTarget";
import { filterProfileScriptGroups, loadProfileScripts, type ProfileScriptGroup, type ProfileScriptTable } from "@/scripts/lib/profileScripts";
import { CatalogFeature, supportsCatalogFeature, type ManagedTableKind } from "@/shared/utils/protocolEnums";
import { TableKindFilter } from "@/tables/table_kind_filter/TableKindFilter";
import { isTableKindVisible, tableKindOf, useTableKindFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import { uiText } from "@/shared/utils/uiText";
import { ScriptDetails } from "./ScriptDetails";

type ScriptTarget = ProfileScriptTable & { kind: ManagedTableKind; global: boolean };

type Props = {
  profile: string;
  onEdit: (table: ProfileScriptTable, script: FormTableScript) => void;
  onCreate: (table: ProfileScriptTable) => void;
};

function tableKey({ profile, table }: ProfileScriptTable) {
  return JSON.stringify([profile, table]);
}

function byTable(a: ProfileScriptTable, b: ProfileScriptTable) {
  return a.table.localeCompare(b.table) || a.profile.localeCompare(b.profile);
}

export function ProfileScriptBrowser({ profile, onEdit, onCreate }: Props) {
  const session = useWorkspaceSession();
  const [tables, setTables] = useState<ScriptTarget[]>([]);
  const [groups, setGroups] = useState<ProfileScriptGroup[]>([]);
  const [failures, setFailures] = useState<{ table: string; message: string }[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState<"initial" | "refresh" | null>(profile ? "initial" : null);
  const [search, setSearch] = useState("");
  const [createTable, setCreateTable] = useState("");
  const request = useRef(0);

  const load = useCallback(async (force = false) => {
    const current = ++request.current;
    if (!force) {
      setGroups([]); setFailures([]); setError(""); setTables([]); setCreateTable("");
    }
    if (!session || !profile) { setLoading(null); return; }
    const isCurrent = () => request.current === current && session.isCurrent();
    setLoading(force ? "refresh" : "initial");
    try {
      const details = await session.profileDetails(profile).fetch({ force });
      if (!isCurrent()) return;
      const seen = new Set<string>();
      const targets: ScriptTarget[] = [];
      const detailTables: { name: string; table_kind?: number; global?: boolean; catalog_features?: number[] }[] = details.tables ?? [];
      for (const table of detailTables) {
        if (!supportsCatalogFeature(table, CatalogFeature.Scripts)) continue;
        const resolution = tableProfile(table, profile);
        if (resolution.conflict || resolution.malformed) throw new Error(profileMetadataError(table.name, resolution));
        const key = JSON.stringify([resolution.profile, table.name]);
        if (seen.has(key)) continue;
        seen.add(key);
        targets.push({ profile: resolution.profile, table: table.name, kind: tableKindOf(table), global: !!table.global });
      }
      targets.sort(byTable);
      if (!force) setTables(targets);
      const nextGroups: ProfileScriptGroup[] = [];
      const nextFailures: typeof failures = [];
      await loadProfileScripts(targets, async (table) => formScriptsFromResponse(await scriptsApi.getTableScripts(table.profile, table.table)), (result) => {
        if (result.kind === "loaded") {
          nextGroups.push(result.group);
          if (!force) setGroups([...nextGroups].sort(byTable));
        } else {
          nextFailures.push({ table: `${result.table.profile}.${result.table.table}`, message: translateError(result.cause) });
          if (!force) setFailures([...nextFailures]);
        }
      }, isCurrent);
      if (!isCurrent() || !force) return;
      setError("");
      setTables(targets);
      setCreateTable((key) => targets.some((table) => tableKey(table) === key) ? key : "");
      setGroups(nextGroups.sort(byTable));
      setFailures(nextFailures);
    } catch (cause) {
      if (!isCurrent()) return;
      setGroups([]); setFailures([]); setTables([]); setCreateTable("");
      setError(translateError(cause));
    } finally {
      if (isCurrent()) setLoading(null);
    }
  }, [session, profile]);

  useEffect(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]);

  const visible = useMemo(() => filterProfileScriptGroups(groups, search), [groups, search]);
  const hiddenKinds = useTableKindFilter((state) => state.hidden);
  const listedTables = tables.filter((table) => tableKey(table) === createTable || isTableKindVisible(table.kind, table.global, hiddenKinds));
  const count = groups.reduce((sum, group) => sum + group.scripts.length, 0);

  return <Card>
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Code2 className="h-4 w-4" />
          {tr("logic-all-profile-scripts")}
          <Badge variant="secondary">{count} {tr("msg-script-s")}</Badge>
          {profile && <Hint id="logic-profile-overview" args={{ profile }} />}
        </CardTitle>
        <RefreshButton loading={!!loading} disabled={!profile || !session} onRefresh={() => load(true)} />
      </div>
      {!profile && <CardDescription>{tr("logic-choose-profile")}</CardDescription>}
    </CardHeader>
    <CardContent className="space-y-4">
      {profile && <Toolbar>
        <ToolbarField grow className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tr("logic-search-scripts")} aria-label={tr("logic-search-scripts")} type="search" />
        </ToolbarField>
        <ToolbarGroup className="min-w-0 max-w-full shrink flex-wrap max-sm:w-full">
          <TableKindFilter />
          <Select value={createTable} onValueChange={setCreateTable} disabled={tables.length === 0 || loading === "refresh"}>
            <SelectTrigger className="w-56 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1" aria-label={tr("gui-select-table")}><SelectValue placeholder={tr("gui-select-table")} /></SelectTrigger>
            <SelectContent>
              {listedTables.map((table) => <SelectItem key={tableKey(table)} value={tableKey(table)}>{table.table}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button disabled={!createTable || loading === "refresh"} onClick={() => { const table = tables.find((item) => tableKey(item) === createTable); if (table) onCreate(table); }}>
            <Plus className="h-4 w-4" />{tr("msg-create-logic")}
          </Button>
        </ToolbarGroup>
      </Toolbar>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {failures.length > 0 && <FeedbackAlert tone="warning">
        {tr("logic-profile-incomplete")}
        <ul className="mt-2 space-y-1">
          {failures.map((failure) => <li key={failure.table}>{failure.table}: {failure.message}</li>)}
        </ul>
      </FeedbackAlert>}
      {loading === "initial" && <LoadingStatus label={tr("gui-loading-scripts")} />}
      {profile && loading !== "initial" && !error && visible.length === 0 && <div className="space-y-2 rounded-lg border border-dashed bg-muted p-6 text-center">
        <SearchX className="mx-auto h-6 w-6 text-muted-foreground" />
        <p className="flex items-center justify-center gap-1.5 text-sm font-medium">{search.trim() ? tr("logic-no-matching-scripts") : failures.length ? tr("logic-no-loaded-scripts") : tr("logic-no-profile-scripts")}<Hint id={search.trim() ? "logic-search-hint" : "logic-create-hint"} /></p>
      </div>}
      {visible.map((group) => <section key={JSON.stringify([group.profile, group.table])} className="min-w-0 overflow-hidden rounded-lg border">
        <header className="flex items-center gap-2 border-b bg-muted px-3 py-2">
          <Table2 className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-sm font-semibold">{group.table}</span>
          {group.profile !== profile && <span className={uiText.hint}>{group.profile}</span>}
          <Badge variant="secondary" className="ml-auto">{group.scripts.length}</Badge>
        </header>
        <div className="divide-y">
          {group.scripts.map((item) => <Collapsible key={item.id || item.targetColumn} className="min-w-0">
            <div className="flex items-center gap-1 pr-2">
              <CollapsibleTrigger asChild>
                <button type="button" className="group flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
                  <span className="shrink-0 font-mono text-sm max-sm:min-w-0 max-sm:shrink max-sm:truncate">{item.targetColumn}</span>
                  {item.targetColumnType && <Badge variant="outline" className="shrink-0 font-normal">{item.targetColumnType}</Badge>}
                  {item.description && <span className="min-w-0 truncate text-xs text-muted-foreground">{item.description}</span>}
                </button>
              </CollapsibleTrigger>
              <Button variant="ghost" size="sm" className="h-7 shrink-0 text-xs" disabled={loading === "refresh"} onClick={() => onEdit(group, item)}>
                <Pencil className="h-3.5 w-3.5" />{tr("gui-edit")}
              </Button>
            </div>
            <CollapsibleContent className="min-w-0 space-y-2 border-t bg-muted px-3 py-3 pl-9 max-sm:pl-3">
              <ScriptDetails item={item} />
            </CollapsibleContent>
          </Collapsible>)}
        </div>
      </section>)}
    </CardContent>
  </Card>;
}
