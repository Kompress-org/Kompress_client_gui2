import { translate as tr, translateError } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eye } from "lucide-react";
import { CarryEditor } from "@/components/forms/CarryEditor";
import { describeFieldBehaviour } from "@/lib/forms/behaviour";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";
import {
  effectiveTableSetup,
  type EffectiveSetupColumn,
  type EffectiveTableSetup,
  type SetupSourceState,
} from "@/lib/forms/effectiveTableSetup";
import { tableProfile, profileMetadataError } from "@/lib/forms/tableTarget";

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

function ColumnSetupRow({ column }: { column: EffectiveSetupColumn }) {
  const access = column.readOnly === undefined ? tr("ui-unavailable") : column.readOnly ? tr("gui-read-only") : tr("table-editable");
  return (
    <details className="group border-b last:border-b-0">
      <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 px-4 py-3 text-sm hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_5rem_7rem]">
        <span className="flex min-w-0 items-start gap-2 font-medium">
          <span aria-hidden="true" className="text-muted-foreground transition-transform group-open:rotate-90">›</span>
          <span className="break-words">{column.name}</span>
        </span>
        <span className="break-words text-muted-foreground">{column.logicalType ?? column.physicalType ?? tr("msg-type-unavailable")}</span>
        <span><span className="mr-1 text-muted-foreground sm:hidden">{tr("td-required")}:</span>{availableLabel(column.required)}</span>
        <span className="text-muted-foreground">{access}</span>
        {(column.generated || column.hiddenFromForms || column.linkTarget) && (
          <span className="col-span-full flex flex-wrap gap-2 pl-4 text-xs text-muted-foreground">
            {column.generated && <Badge variant="secondary">{tr("column-flag-generated")}</Badge>}
            {column.hiddenFromForms && <Badge variant="outline">{tr("column-flag-hidden-from-forms")}</Badge>}
            {column.linkTarget && <span className="break-all">→ {column.linkTarget}</span>}
          </span>
        )}
      </summary>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-4 gap-y-2 border-t bg-muted/20 px-8 py-4 text-sm">
        <dt className="text-muted-foreground">{tr("gui-physical-sql")}</dt>
        <dd className="break-all font-mono">{availableLabel(column.physicalType)}</dd>
        <dt className="text-muted-foreground">{tr("gui-nullable")}</dt>
        <dd>{availableLabel(column.nullable)}</dd>
        {column.generatedFrom && <><dt className="text-muted-foreground">{tr("gui-generated-from")}</dt><dd className="break-all">{column.generatedFrom}</dd></>}
        {column.quantityLedger === true && <><dt className="text-muted-foreground">{tr("td-quantity-ledger")}</dt><dd>{tr("common-yes")}</dd></>}
        {column.currency && <><dt className="text-muted-foreground">{tr("td-currency")}</dt><dd className="break-all">{column.currency}</dd></>}
        {column.carryRule && <><dt className="text-muted-foreground">{tr("gui-carry-device-local")}</dt><dd>{describeFieldBehaviour(column.carryRule)}</dd></>}
      </dl>
    </details>
  );
}

export default function InspectPage() {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const tableName = params.get("table") ?? ws.selectedTable;
  const profileName = params.get("profile") ?? ws.selectedProfileForTable;
  const lookupScope = params.get("scope") ?? ws.selectedProfile;
  const initialTab = params.get("tab") === "settings" ? "settings" : "inspect";
  if (!tableName || !profileName) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">{tr("gui-inspect")}</h1>
        <Button variant="outline" onClick={() => {
          if (confirmDiscardUnsavedChanges()) nav("/tables");
        }}>{tr("td-choose-table")}</Button>
      </div>
    );
  }
  return <TableInspection key={JSON.stringify([lookupScope, profileName, tableName, initialTab])} tableName={tableName} profileName={profileName} lookupScope={lookupScope} initialTab={initialTab} />;
}

function TableInspection({ tableName, profileName, lookupScope, initialTab }: { tableName: string; profileName: string; lookupScope: string; initialTab: string }) {
  const ws = useWorkspace();
  const nav = useNavigate();
  const [selected, setSelected] = useState<{ name: string; profile: string } | null>(null);
  const [inspectSetup, setInspectSetup] = useState<EffectiveTableSetup | null>(null);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [carryOpened, setCarryOpened] = useState(initialTab === "settings");
  const [columnQuery, setColumnQuery] = useState("");
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectError, setInspectError] = useState("");
  const inspectRequest = useRef(0);
  const selectedProfileRef = useRef(lookupScope);
  selectedProfileRef.current = lookupScope;

  useEffect(() => {
    const target = { name: tableName, profile_name: profileName };
    void inspect(target);
    return () => {
      inspectRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableName, profileName, lookupScope, initialTab]);

  async function inspect(table: any) {
    const name = table.name ?? table.table_name ?? table.id;
    const lookupProfile = lookupScope;
    const profileResolution = tableProfile(table, lookupProfile);
    const request = ++inspectRequest.current;
    setColumnQuery("");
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
    const [structure, details, navigation, carry] = await Promise.allSettled([
      api.getTableStructure(ownerProfile, name),
      api.getProfileDetails(ownerProfile),
      api.getRecordNavigation(`${ownerProfile}/${name}`),
      api.getCarryRules(`${ownerProfile}/${name}`),
    ]);
    if (request !== inspectRequest.current || selectedProfileRef.current !== lookupProfile) return;
    setInspectSetup(effectiveTableSetup({
      tableName: name,
      selectedProfile: lookupProfile,
      structure: structure.status === "fulfilled" ? structure.value : undefined,
      profileDetails: details.status === "fulfilled" ? details.value : undefined,
      navigation: navigation.status === "fulfilled" ? navigation.value : undefined,
      carryRules: carry.status === "fulfilled" ? Object.fromEntries(Object.entries(carry.value.self ?? {}).map(([field, mapping]) => [field, mapping.rule])) : undefined,
    }));
    setInspectBusy(false);
  }

  const columnSearch = columnQuery.trim().toLocaleLowerCase();
  const visibleColumns = (inspectSetup?.columns ?? []).filter((column) =>
    `${column.name} ${column.logicalType ?? ""} ${column.physicalType ?? ""} ${column.linkTarget ?? ""}`.toLocaleLowerCase().includes(columnSearch)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight"><Eye className="h-6 w-6 text-primary" />{tr("gui-inspect")}</h1>
        <Button variant="outline" onClick={() => {
          if (confirmDiscardUnsavedChanges()) nav("/tables");
        }}>{tr("nav-tables")}</Button>
      </div>
      <Tabs className="gap-4 rounded-lg border bg-card p-4 sm:p-6" value={activeTab} onValueChange={(value) => {
        if (value === "settings") setCarryOpened(true);
        setActiveTab(value);
      }}>

        <div className="min-w-0">
          <h2 id="table-inspector-title" className="break-words text-lg font-semibold">{tableName}</h2>
          <p className="break-words text-sm text-muted-foreground">{profileName}</p>
        </div>
        <TabsList className="h-auto w-fit self-start p-0.5">
          <TabsTrigger className="min-h-7 flex-none px-2.5 py-0.5 text-xs" value="inspect">{tr("gui-inspect")}</TabsTrigger>
          <TabsTrigger className="min-h-7 flex-none px-2.5 py-0.5 text-xs" value="settings" disabled={!selected || !!inspectError}>{tr("nav-settings")}</TabsTrigger>
        </TabsList>
        <TabsContent value="inspect">
      {selected && (
        <section aria-labelledby="table-inspector-title" className="space-y-4">
          {inspectError ? (
            <Alert variant="destructive"><AlertDescription>{inspectError}</AlertDescription></Alert>
          ) : inspectBusy ? (
            <div className="space-y-2" aria-label={tr("table-loading-setup", { table: selected?.name ?? "" })}>
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : inspectSetup ? (
            <>
              {(() => {
                const problems = [
                  sourceProblem(tr("table-physical-structure"), inspectSetup.sources.structure),
                  sourceProblem(tr("table-profile-metadata"), inspectSetup.sources.profileDetails),
                  sourceProblem(tr("table-device-local-carry-rules"), inspectSetup.sources.carryRules),
                ].filter(Boolean);
                if (inspectSetup.navigation.state !== "available") problems.push(tr("table-navigation-metadata-state", { state: inspectSetup.navigation.state }));
                return problems.length > 0 ? (
                  <Alert className="shrink-0">
                    <AlertDescription className="text-xs">
                      {tr("msg-some-setup-is-unavailable")}
                      {problems.join(" · ")}
                      .
                      <Button size="sm" variant="outline" className="mt-2" onClick={() => {
                        if (selected) void inspect({ name: selected.name, profile_name: selected.profile });
                      }}>{tr("common-retry")}</Button>
                    </AlertDescription>
                  </Alert>
                ) : null;
              })()}
              <Input value={columnQuery} onChange={(event) => setColumnQuery(event.target.value)} placeholder={tr("table-inspect-search")} aria-label={tr("table-inspect-search")} className="shrink-0" />
              <div className="rounded-md border">
                <div className="sticky top-0 z-10 hidden grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_5rem_7rem] gap-3 border-b bg-muted px-4 py-2 text-xs font-medium text-muted-foreground sm:grid">
                  <span>{tr("td-column-label")}</span><span>{tr("td-column-type")}</span><span>{tr("td-required")}</span><span>{tr("td-tab-access")}</span>
                </div>
                {visibleColumns.map((column) => <ColumnSetupRow key={`${selected?.profile}/${selected?.name}/${column.name}`} column={column} />)}
                {inspectSetup.columns.length === 0 ? (
                  <p className="p-6 text-sm text-muted-foreground">{tr("gui-no-valid-column-metadata-is-available-for-this-table")}</p>
                ) : visibleColumns.length === 0 && (
                  <p className="p-6 text-sm text-muted-foreground">{tr("table-inspect-no-matches")}</p>
                )}
                <details className="border-t p-4 text-sm" key={`${selected?.profile}/${selected?.name}`}>
                  <summary className="cursor-pointer font-medium">{tr("table-inspect-details")}</summary>
                  <div className="pt-3">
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

                      <section className="rounded-md border bg-card p-3 space-y-1 sm:col-span-2 lg:col-span-1">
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

                  </div>
                </details>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground">{tr("gui-effective-setup-is-unavailable-for-the-selected-table")}</p>}
        </section>
      )}

        </TabsContent>
        <TabsContent value="settings" forceMount className="data-[state=inactive]:hidden">
          {carryOpened && <CarryEditor profile={profileName} table={tableName} onSaved={() => {
            void inspect({ name: tableName, profile_name: profileName });
            setActiveTab("inspect");
          }} onCancel={() => { setCarryOpened(false); setActiveTab("inspect"); }} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
