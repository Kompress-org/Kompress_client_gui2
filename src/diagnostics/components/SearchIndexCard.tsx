import { useEffect, useState } from "react";
import { RefreshIcon } from "@/shared/layout/RefreshButton";
import { recordsApi } from "@/records/api";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { translate as tr, translateError } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import { RecordSelectionDialog } from "@/records/components/RecordSelectionDialog";
import { TableKindFilter } from "@/tables/table_kind_filter/TableKindFilter";
import { isTableKindVisible, tableKindOf, useTableKindFilter } from "@/tables/table_kind_filter/hiddenTableKinds";
import type { ManagedTableKind } from "@/shared/utils/protocolEnums";
import { uiText } from "@/shared/utils/uiText";

type ProfileTables = { name: string; tables: { name: string; global: boolean; kind: ManagedTableKind }[] };

// The profile tree lists each profile's own tables plus the shared ones, which
// are indexed separately inside every profile.
export function SearchIndexCard({ canRebuildTables, canRebuildProfiles }: { canRebuildTables: boolean; canRebuildProfiles: boolean }) {
  const confirm = useConfirm();
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const [profiles, setProfiles] = useState<ProfileTables[]>([]);
  const [profile, setProfile] = useState("");
  const [table, setTable] = useState("");
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<"rows" | "table" | "profile" | null>(null);
  const [recordChoices, setRecordChoices] = useState<Record<string, string>>({});
  const [recordPickerOpen, setRecordPickerOpen] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const tables = profiles.find((item) => item.name === profile)?.tables ?? [];
  const hiddenKinds = useTableKindFilter((state) => state.hidden);
  const listed = tables.filter((item) => isTableKindVisible(item.kind, hiddenKinds, item.name === table));

  useEffect(() => {
    setProfiles([]);
    setProfile("");
    setLoadError("");
    if (!session) return;
    let cancelled = false;
    void session.profileTree.fetch().then((tree) => {
      if (cancelled || !session.isCurrent()) return;
      const loaded: ProfileTables[] = (tree.profiles ?? []).map((item: any) => ({
        name: item.name,
        tables: Array.from(new Map<string, ProfileTables["tables"][number]>((item.tables ?? [])
          .map((entry: any) => [entry.name, { name: entry.name, global: !!entry.global, kind: tableKindOf(entry) }])).values()),
      }));
      setProfiles(loaded);
      const remembered = ws.selectedProfileForTable || ws.selectedProfile;
      setProfile(loaded.some((item) => item.name === remembered) ? remembered : "");
    }).catch((cause) => { if (!cancelled && session.isCurrent()) setLoadError(translateError(cause)); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  useEffect(() => {
    setTable((current) => tables.some((item) => item.name === current) ? current
      : tables.some((item) => item.name === ws.selectedTable) ? ws.selectedTable : tables[0]?.name ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, profiles]);

  useEffect(() => {
    setRecordChoices({});
    setRecordPickerOpen(false);
    setError("");
    setResult("");
  }, [profile, table]);

  async function run(kind: "rows" | "table" | "profile") {
    if (!profile) return;
    if (kind !== "rows") {
      const confirmed = await confirm({
        title: tr(kind === "table" ? "admin-reindex-whole-table" : "admin-reindex-whole-profile"),
        description: tr(
          kind === "table" ? "admin-reindex-confirm-table" : "admin-reindex-confirm-profile",
          kind === "table" ? { table, profile } : { profile },
        ),
        destructive: true,
      });
      if (!confirmed) return;
    }
    setBusy(kind);
    try {
      const outcome = kind === "rows"
        ? await recordsApi.reindexTableChunk(profile, table, Object.keys(recordChoices))
        : kind === "table"
          ? await recordsApi.reindexTable(profile, table)
          : await recordsApi.reindexProfile(profile);
      setError("");
      setResult(tr("admin-reindex-complete", {
        rows: outcome.row_count,
        tables: outcome.affected_tables,
      }));
    } catch (cause) {
      setResult("");
      setError(translateError(cause));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <RefreshIcon busy={busy !== null} />
          {tr("admin-reindex-title")}
          <Hint id="admin-reindex-description" />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loadError && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{loadError}</ErrorAlert>}
        <div className="space-y-2 max-w-sm">
          <Label>{tr("admin-reindex-profile")}</Label>
          <Select value={profile} onValueChange={setProfile} disabled={busy !== null}>
            <SelectTrigger><SelectValue placeholder={tr("gui-choose-a-workspace")} /></SelectTrigger>
            <SelectContent>
              {profiles.map((item) => (
                <SelectItem key={item.name} value={item.name}>{item.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!profile ? (<FeedbackAlert tone="info">{tr("admin-reindex-select-profile")}</FeedbackAlert>
        ) : (
          <>
            {canRebuildTables && (
              <>
                <div className="max-w-sm">
                  <div className="space-y-2">
                    <Label>{tr("admin-reindex-table")}</Label>
                    <TableKindFilter />
                    <Select value={table} onValueChange={setTable} disabled={busy !== null || tables.length === 0}>
                      <SelectTrigger>
                        <SelectValue placeholder={tr("msg-select-a-table")} />
                      </SelectTrigger>
                      <SelectContent>
                        {listed.map((item) => (
                          <SelectItem key={item.name} value={item.name}>
                            {item.name}
                            {item.global ? ` · ${tr("gui-global")}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 rounded-md border p-4">
                  <Button variant="outline" disabled={busy !== null || !table} onClick={() => setRecordPickerOpen(true)}>{tr("admin-reindex-pick-records")}</Button>
                  <span className={uiText.help}>{tr("admin-reindex-selection-count", { count: Object.keys(recordChoices).length })}</span>
                  <Button aria-busy={busy === "rows"} disabled={busy !== null || Object.keys(recordChoices).length === 0} onClick={() => void run("rows")}>
                    {tr("admin-reindex-refresh-selected", { count: Object.keys(recordChoices).length })}
                  </Button>
                </div>
                <RecordSelectionDialog key={`${profile}/${table}`} open={recordPickerOpen} onOpenChange={setRecordPickerOpen}
                  title={tr("admin-reindex-pick-records")} description={tr("admin-reindex-grid-help")} limit={10000}
                  profile={profile} table={table} selected={recordChoices} onApply={setRecordChoices} />
              </>
            )}
            <div className="flex flex-wrap gap-2">
              {canRebuildTables && (
                <Button variant="secondary" aria-busy={busy === "table"} disabled={busy !== null || !table} onClick={() => void run("table")}>
                  {tr("admin-reindex-whole-table")}
                </Button>
              )}
              {canRebuildProfiles && (
                <Button aria-busy={busy === "profile"} disabled={busy !== null} onClick={() => void run("profile")}>
                  {tr("admin-reindex-whole-profile")}
                </Button>
              )}
            </div>
            {error && (
              <ErrorAlert className={busy ? "invisible" : undefined} descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
            )}
            {result && (<FeedbackAlert className={busy ? "invisible" : undefined} tone="success">{result}</FeedbackAlert>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
