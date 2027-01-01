import { tablesApi, type ColumnInfo } from "@/tables/api";
import { workspaceApi } from "@/workspace/api";
import { scriptsApi } from "@/scripts/api";
import { validationApi } from "@/validation/api";
import { interactionsApi } from "@/interactions/api";
import type { TableInteractionRule } from "@/interactions/types";
import { recordsApi } from "@/records/api";
import { accountingTables, type AccountingTable } from "@/modules/accounting/lib/accountingWorkspace";
import { freshAnswer, invalidateReads, queryClient, type ServerRead } from "@/shared/api/queryClient";
import type { WorkspaceSession } from "@/workspace/workspaceCache";
import { useWorkspace } from "@/workspace/store";
import { hydrateSavedLinks, recordLookupsSuspended, recordResolvedLinks } from "./linkVersions";
import { recordIdFromResponse } from "./openExactRecord";
import { currencySourcesOf, layOutMoneyFields, type CurrencySource } from "./moneyLayout";
import { moneyCurrenciesOf, type MoneyCurrency } from "./interactionColumns";
import { buildRecordFieldDefinitions } from "./recordFields";
import { formScriptsFromResponse, type FormTableScript } from "./scripts";
import { createEmptyFormState, pendingLinkHydrations, type FormStateShape } from "./state";
import type { FieldValidation } from "./validation";

export type RecordMetadata = {
  key: string;
  complete: boolean;
  structure: any;
  details: any;
  scripts: FormTableScript[];
  rawValidations: FieldValidation[];
  /** What `kompress_app::field_info` says each column is; empty when it could not be loaded. */
  columnInfo: ColumnInfo[];
  carry: FormStateShape["carry"];
  accountingTable: AccountingTable | undefined;
  hasLedger: boolean;
  currencySources: CurrencySource[];
  /** The table's interactive dialog rules; empty when they could not be loaded. */
  interactions: TableInteractionRule[];
  moneyCurrencies: Record<string, MoneyCurrency>;
  ownerProfile: string;
};

type NavigationMode = "id" | "position";
type Session = WorkspaceSession | null | undefined;
type Exact = { id: string };
type FetchOptions = {
  force?: boolean;
  /** Read ahead of the person, see `ServerRead`. */
  speculative?: boolean;
  /** Whether the person still waits. Asked before reading again in place of a guess that failed. */
  wanted?: () => boolean;
};

export type PrefetchedTableOpen = {
  navigationMode: NavigationMode;
  metadata: RecordMetadata;
  loaded: any;
  /** Pre-fetched linked record responses keyed by `${tableName}\0${id}` so RecordPage can hydrate links synchronously on render #1. */
  linkRecords: Record<string, any>;
};

// Opened tables and their navigation mode are read again after every change. The changes are counted in the key instead of
// dropping the requests on their way, so a table still opens while an import saves rows many times a second.
let navigationRevision = 0;

export function invalidateRecordNavigation(): void {
  navigationRevision += 1;
}

function requireCurrent(session: Session): void {
  if (session && !session.isCurrent()) throw new Error("Workspace session changed");
}

function navigationQuery(session: WorkspaceSession, tablePath: string, { speculative }: FetchOptions): ServerRead<NavigationMode> {
  return {
    queryKey: [...session.queryKey, "recordNavigation", navigationRevision, tablePath],
    queryFn: () => tablesApi.getRecordNavigation(tablePath).then(({ effective }) => effective),
    staleTime: 60_000,
    gcTime: 60_000,
    meta: { speculative },
  };
}

function metadataQuery(session: WorkspaceSession, schemaRevision: number, profile: string, metadataProfile: string, table: string, options: FetchOptions = {}): ServerRead<RecordMetadata> {
  return {
    queryKey: [...session.queryKey, "tableMetadata", schemaRevision, profile, metadataProfile, table],
    queryFn: () => loadMetadata(session, profile, metadataProfile, table, options),
    staleTime: 60_000,
    gcTime: 60_000,
    meta: { speculative: options.speculative },
  };
}

function openQuery(session: WorkspaceSession, recordDataRevision: number, schemaRevision: number, profile: string, metadataProfile: string, table: string, exact?: Exact, options: FetchOptions = {}): ServerRead<PrefetchedTableOpen> {
  return {
    queryKey: [...session.queryKey, "tableOpen", navigationRevision, recordDataRevision, schemaRevision, profile, metadataProfile, table, exact?.id ?? ""],
    // Another editor may share the request, so it does not end with the first one.
    queryFn: () => loadTableOpen(session, schemaRevision, profile, metadataProfile, table, exact, { ...options, wanted: undefined }),
    staleTime: 15_000,
    gcTime: 15_000,
    meta: { speculative: options.speculative },
  };
}

/** `force` also replaces a request on its way, which may predate the change. Whoever waits for that one gets the new answer. */
function readTable<T>(session: WorkspaceSession, query: ServerRead<T>, { force, wanted }: FetchOptions): Promise<T> {
  if (force) invalidateReads({ queryKey: query.queryKey, exact: true });
  return session.read(query, wanted);
}

/** Ends a guess only with the last of its requests, so none still runs when the person's own read takes over from it. */
async function together<T extends readonly unknown[] | []>(requests: T, { speculative }: FetchOptions) {
  if (speculative) await Promise.allSettled(requests);
  return Promise.all(requests);
}

/** Pointing at many tables in a row reads only the first few ahead. The others are read when they are opened. */
function readAhead(session: WorkspaceSession, kind: "tableMetadata" | "tableOpen", limit: number, query: ServerRead<unknown>): void {
  if (queryClient.isFetching({ queryKey: [...session.queryKey, kind] }) < limit) void queryClient.query(query).catch(() => {});
}

async function loadMetadata(session: Session, profile: string, metadataProfile: string, table: string, options: FetchOptions): Promise<RecordMetadata> {
  requireCurrent(session);
  let complete = true;
  const [structure, details, scripts, validation, columnInfo, carryRules, interactions] = await together([
    tablesApi.getTableStructure(metadataProfile, table).catch(() => { complete = false; return { columns: [] }; }),
    (session ? session.profileDetails(metadataProfile).fetch({ force: options.force }) : workspaceApi.getProfileDetails(metadataProfile))
      .catch(() => { complete = false; return null; }),
    scriptsApi.getTableScripts(profile, table).catch(() => { complete = false; return { scripts: [] }; }),
    validationApi.getTableValidation(profile, table).catch(() => { complete = false; return { fields: [] }; }),
    tablesApi.getTableColumnInfo(profile, table, metadataProfile).catch((): ColumnInfo[] => { complete = false; return []; }),
    tablesApi.getCarryRules(profile, table),
    interactionsApi.getTableInteractions(profile, table).then(({ rules }) => rules)
      .catch((): TableInteractionRule[] => { complete = false; return []; }),
  ], options);
  requireCurrent(session);
  const tableDetail = details?.tables?.find((candidate: { name: string }) => candidate.name === table);
  const hasLedger = (tableDetail?.columns ?? []).some((column: any) =>
    String(column.field_type ?? column.fieldType ?? "").trim().toUpperCase() === "ACCOUNTING")
    || Object.values(tableDetail?.column_behaviors ?? {}).some((behavior: any) =>
      String(behavior.generated_from ?? "").toLowerCase() === "accounting");
  const metadata: RecordMetadata = {
    key: JSON.stringify([profile, metadataProfile, table]), complete, structure, details,
    scripts: formScriptsFromResponse(scripts),
    rawValidations: validation.fields ?? validation.validations ?? [],
    columnInfo: columnInfo ?? [],
    carry: { effective: carryRules.effective, defaults_changed: carryRules.defaults_changed },
    accountingTable: accountingTables(details, profile).find((candidate) => candidate.name === table),
    hasLedger,
    currencySources: currencySourcesOf(structure),
    interactions,
    moneyCurrencies: moneyCurrenciesOf(structure),
    ownerProfile: tableDetail?.global ? tableDetail.profile_name ?? tableDetail.profileName ?? profile : profile,
  };
  if (!complete) throw new Incomplete(metadata);
  return metadata;
}

// Return partial results to the active editor. Thrown, they are never cached as an answer.
class Incomplete<T> {
  constructor(readonly value: T) {}

  static recover<T>(error: unknown): T {
    if (error instanceof Incomplete) return error.value;
    throw error;
  }
}

export function fetchTableMetadata(session: Session, schemaRevision: number, profile: string, metadataProfile: string, table: string, options: FetchOptions = {}): Promise<RecordMetadata> {
  const pending = session?.isCurrent()
    ? readTable(session, metadataQuery(session, schemaRevision, profile, metadataProfile, table, options), options)
    : loadMetadata(session, profile, metadataProfile, table, options);
  return pending.catch(Incomplete.recover<RecordMetadata>);
}

export function peekTableMetadata(session: Session, schemaRevision: number, profile: string, metadataProfile: string, table: string): RecordMetadata | undefined {
  if (session?.isCurrent()) return freshAnswer(metadataQuery(session, schemaRevision, profile, metadataProfile, table));
}

async function loadSelectedRecord(session: Session, profile: string, table: string, mode: NavigationMode, exact?: Exact) {
  requireCurrent(session);
  if (exact?.id) return recordsApi.getRecordForNavigation(profile, table, exact.id, mode);
  return recordsApi.getLastRecord(profile, table, mode);
}

async function loadTableOpen(session: Session, schemaRevision: number, profile: string, metadataProfile: string, table: string, exact?: Exact, options: FetchOptions = {}): Promise<PrefetchedTableOpen> {
  requireCurrent(session);
  const navigation = `${profile}/${table}`;
  const mode = session ? session.read(navigationQuery(session, navigation, options))
    : tablesApi.getRecordNavigation(navigation).then(({ effective }) => effective);
  const [navigationMode, loaded, metadata] = await together([
    mode,
    mode.then((navigationMode) => loadSelectedRecord(session, metadataProfile, table, navigationMode, exact)),
    fetchTableMetadata(session, schemaRevision, profile, metadataProfile, table, options),
  ], options);
  requireCurrent(session);
  const linkRecords: Record<string, any> = {};
  const { structure, details, scripts, columnInfo } = metadata;
  const columns = structure.columns ?? structure.table_structure?.columns ?? [];
  const fields = layOutMoneyFields(buildRecordFieldDefinitions(columns, details, table, scripts, columnInfo)
    .filter((field) => !field.dataKey.startsWith("__link_display_")), structure);
  const form = createEmptyFormState(profile, table, fields);
  const row = loaded.row ?? loaded.data ?? loaded;
  const data = row?.data ?? row ?? {};
  fields.forEach((field, index) => {
    if (!field.childReference) form.values[index] = data[field.dataKey] != null
      ? String(data[field.dataKey]) : "";
  });
  form.id = recordIdFromResponse(loaded) ?? "";
  form.baselineValues = [...form.values];
  form.lookupsSuspended = recordLookupsSuspended(loaded);
  form.resolvedLinks = recordResolvedLinks(loaded);
  hydrateSavedLinks(form);
  const links = new Map(pendingLinkHydrations(form).map((link) => [`${link.tableName}\0${link.id}`, link]));
  await Promise.all([...links].map(async ([key, { tableName, id }]) => {
    try { linkRecords[key] = await recordsApi.getRecord(metadataProfile, tableName, id); } catch {}
  }));
  requireCurrent(session);
  const result = { navigationMode, metadata, loaded, linkRecords };
  if (!metadata.complete) throw new Incomplete(result);
  return result;
}

export function prefetchTableOpen(session: Session, profile: string, metadataProfile: string, table: string, exact?: Exact): void {
  if (!session?.isCurrent()) return;
  const { recordDataRevision, schemaRevision } = useWorkspace.getState();
  readAhead(session, "tableOpen", 3, openQuery(session, recordDataRevision, schemaRevision, profile, metadataProfile, table, exact, { speculative: true }));
}

export function peekPrefetchedTableOpen(session: Session, recordDataRevision: number, schemaRevision: number, profile: string, metadataProfile: string, table: string, exact?: Exact): PrefetchedTableOpen | undefined {
  if (session?.isCurrent()) return freshAnswer(openQuery(session, recordDataRevision, schemaRevision, profile, metadataProfile, table, exact));
}

export function loadOrJoinTableOpen(session: Session, recordDataRevision: number, schemaRevision: number, profile: string, metadataProfile: string, table: string, exact?: Exact, options: FetchOptions = {}): Promise<PrefetchedTableOpen> {
  const pending = session?.isCurrent()
    ? readTable(session, openQuery(session, recordDataRevision, schemaRevision, profile, metadataProfile, table, exact, options), options)
    : loadTableOpen(session, schemaRevision, profile, metadataProfile, table, exact, options);
  return pending.catch(Incomplete.recover<PrefetchedTableOpen>);
}

export function prefetchTableMetadata(session: Session, profile: string, metadataProfile: string, table: string): void {
  if (!session?.isCurrent()) return;
  const { schemaRevision } = useWorkspace.getState();
  readAhead(session, "tableMetadata", 4, metadataQuery(session, schemaRevision, profile, metadataProfile, table, { speculative: true }));
}

export function prefetchProfileMetadata(session: Session, profile: string): void {
  if (!session?.isCurrent()) return;
  void session.tableCatalog(profile).fetch().catch(() => {});
  void session.profileDetails(profile).fetch().catch(() => {});
}
