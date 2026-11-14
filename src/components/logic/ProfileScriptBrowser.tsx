import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Code2, Plus, SearchX } from "lucide-react";
import { api } from "@/api/tauri";
import { ErrorAlert, FeedbackAlert } from "@/components/layout/FeedbackAlert";
import { LoadingStatus } from "@/components/layout/LoadingStatus";
import { RefreshButton } from "@/components/layout/RefreshButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { translate as tr, translateError } from "@/i18n";
import { formScriptsFromResponse, type FormTableScript } from "@/lib/forms/scripts";
import { tableProfile, profileMetadataError } from "@/lib/forms/tableTarget";
import { filterProfileScriptGroups, loadProfileScripts, type ProfileScriptGroup, type ProfileScriptTable } from "@/lib/profileScripts";
import { CatalogFeature, supportsCatalogFeature } from "@/lib/protocolEnums";
import { uiText } from "@/lib/uiText";
import { ScriptDetails } from "./ScriptDetails";

type Props = {
  profile: string;
  onEdit: (table: ProfileScriptTable, script: FormTableScript) => void;
  onCreate: (table: ProfileScriptTable) => void;
};

export function ProfileScriptBrowser({ profile, onEdit, onCreate }: Props) {
  const [tables, setTables] = useState<ProfileScriptTable[]>([]);
  const [groups, setGroups] = useState<ProfileScriptGroup[]>([]);
  const [failures, setFailures] = useState<{ table: string; message: string }[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(profile));
  const [search, setSearch] = useState("");
  const [createTable, setCreateTable] = useState("");
  const request = useRef(0);

  const load = useCallback(async () => {
    const current = ++request.current;
    const isCurrent = () => request.current === current;
    setGroups([]); setFailures([]); setError(""); setTables([]); setCreateTable("");
    if (!profile) { setLoading(false); return; }
    setLoading(true);
    try {
      const details = await api.getProfileDetails(profile);
      if (!isCurrent()) return;
      const seen = new Set<string>();
      const targets: ProfileScriptTable[] = [];
      for (const table of details.tables ?? []) {
        if (!supportsCatalogFeature(table, CatalogFeature.Scripts)) continue;
        const resolution = tableProfile(table, profile);
        if (resolution.conflict || resolution.malformed) throw new Error(profileMetadataError(table.name, resolution));
        const key = JSON.stringify([resolution.profile, table.name]);
        if (seen.has(key)) continue;
        seen.add(key);
        targets.push({ profile: resolution.profile, table: table.name });
      }
      targets.sort((a, b) => a.table.localeCompare(b.table) || a.profile.localeCompare(b.profile));
      setTables(targets);
      await loadProfileScripts(targets, async (table) => formScriptsFromResponse(await api.getTableScripts(table.profile, table.table)), (result) => {
        if (result.kind === "loaded") {
          setGroups((previous) => [...previous, result.group].sort((a, b) => a.table.localeCompare(b.table) || a.profile.localeCompare(b.profile)));
        } else {
          setFailures((previous) => [...previous, { table: `${result.table.profile}.${result.table.table}`, message: translateError(result.cause) }]);
        }
      }, isCurrent);
    } catch (cause) {
      if (isCurrent()) setError(translateError(cause));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]);

  const visible = useMemo(() => filterProfileScriptGroups(groups, search), [groups, search]);
  const count = groups.reduce((sum, group) => sum + group.scripts.length, 0);

  return <Card>
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Code2 className="h-4 w-4" />
          {tr("logic-all-profile-scripts")}
          <Badge variant="secondary">{count} {tr("msg-script-s")}</Badge>
        </CardTitle>
        <RefreshButton label={tr("common-refresh")} loading={loading} disabled={!profile} onRefresh={load} />
      </div>
      <CardDescription>{profile ? tr("logic-profile-overview", { profile }) : tr("logic-choose-profile")}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {profile && <>
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tr("logic-search-scripts")} aria-label={tr("logic-search-scripts")} type="search" />
        <div className="flex flex-wrap items-center gap-2">
          <Select value={createTable} onValueChange={setCreateTable} disabled={tables.length === 0}>
            <SelectTrigger className="w-full sm:w-72" aria-label={tr("gui-select-table")}><SelectValue placeholder={tr("gui-select-table")} /></SelectTrigger>
            <SelectContent>
              {tables.map((table, index) => <SelectItem key={JSON.stringify([table.profile, table.table])} value={String(index)}>{table.table}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" disabled={!createTable} onClick={() => { const table = tables[Number(createTable)]; if (table) onCreate(table); }}>
            <Plus className="h-4 w-4" />{tr("msg-create-logic")}
          </Button>
        </div>
      </>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {failures.length > 0 && <FeedbackAlert tone="warning">
        {tr("logic-profile-incomplete")}
        <ul className="mt-2 space-y-1">
          {failures.map((failure) => <li key={failure.table}>{failure.table}: {failure.message}</li>)}
        </ul>
      </FeedbackAlert>}
      {loading && <LoadingStatus label={tr("gui-loading-scripts")} />}
      {profile && !loading && !error && visible.length === 0 && <div className="space-y-2 rounded-lg border border-dashed bg-muted p-6 text-center">
        <SearchX className="mx-auto h-6 w-6 text-muted-foreground" />
        <p className="text-sm font-medium">{search.trim() ? tr("logic-no-matching-scripts") : failures.length ? tr("logic-no-loaded-scripts") : tr("logic-no-profile-scripts")}</p>
        <p className={uiText.hint}>{search.trim() ? tr("logic-search-hint") : tr("logic-create-hint")}</p>
      </div>}
      {visible.map((group) => <details key={JSON.stringify([group.profile, group.table])} open className="min-w-0 rounded-lg border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">
          {group.table} <Badge variant="secondary">{group.scripts.length}</Badge>
          {group.profile !== profile && <span className="ml-2 text-xs text-muted-foreground">{group.profile}</span>}
        </summary>
        <div className="mt-3 space-y-2">
          {group.scripts.map((item) => <details key={item.id || item.targetColumn} className="min-w-0 rounded border p-3">
            <summary className="cursor-pointer text-sm">
              <span className="font-mono">{item.targetColumn}</span>
              {item.targetColumnType && <span className="ml-2 text-xs text-muted-foreground">{item.targetColumnType}</span>}
              {item.description && <span className="ml-2 text-xs text-muted-foreground">{item.description}</span>}
            </summary>
            <div className="mt-3 min-w-0 space-y-2">
              <Button variant="outline" size="sm" onClick={() => onEdit(group, item)}>{tr("gui-edit")}</Button>
              <ScriptDetails item={item} />
            </div>
          </details>)}
        </div>
      </details>)}
    </CardContent>
  </Card>;
}
