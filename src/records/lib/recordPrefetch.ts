import { tablesApi, type ColumnInfo } from "@/tables/api";
import { workspaceApi } from "@/workspace/api";
import { scriptsApi } from "@/scripts/api";
import { validationApi } from "@/validation/api";
import { interactionsApi } from "@/interactions/api";
import type { TableInteractionRule } from "@/interactions/types";
import { recordsApi } from "@/records/api";
import { accountingTables, type AccountingTable } from "@/modules/accounting/lib/accountingWorkspace";
import type { WorkspaceSession } from "@/workspace/workspaceCache";
import { useWorkspace } from "@/workspace/store";
import { isExchangeRateField } from "./computedScripts";
import { hydrateSavedLinks, recordResolvedLinks } from "./linkVersions";
import { currencySourcesOf, layOutMoneyFields, type CurrencySource } from "./moneyLayout";
import { moneyCurrenciesOf, type MoneyCurrency } from "./interactionColumns";
import { buildRecordFieldDefinitions } from "./recordFields";
import { formScriptsFromResponse, type FormTableScript } from "./scripts";
import { createEmptyFormState, pendingLinkHydrations, type FieldDefinition, type FormStateShape } from "./state";
import { TablePrefetchCache } from "../../tables/lib/tablePrefetch";
import { buildFormValidationSet, type FieldValidation } from "./validation";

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
  isGlobal: boolean;
  ownerProfile: string;
  fieldDefs: FieldDefinition[];
  fieldValidations: Array<FieldValidation | null>;
  childReferenceFields: number[];
  quantityLedgerFields: number[];
  serverOwnedFields: number[];
};

type NavigationMode = "id" | "position";
type Session = WorkspaceSession | null | undefined;
type Exact = { id: string; version?: string };
type FetchOptions = { force?: boolean };

export type PrefetchedTableOpen = {
  navigationMode: NavigationMode;
  metadata: RecordMetadata;
  loaded: any;
  /** Pre-fetched linked record responses keyed by `${tableName}\0${id}` so RecordPage can hydrate links synchronously on render #1. */
  linkRecords: Record<string, any>;
};

const metadataCache = new TablePrefetchCache<RecordMetadata>({ capacity: 24, ttlMs: 60_000, maxConcurrentPrefetches: 4 });
const openCache = new TablePrefetchCache<PrefetchedTableOpen>({ capacity: 12, ttlMs: 15_000, maxConcurrentPrefetches: 3 });
const navigation = new Map<string, { mode: NavigationMode; expiresAt: number } | { pending: Promise<NavigationMode> }>();
const identities = new WeakMap<WorkspaceSession, number>();
let nextIdentity = 0;

function scope(session: WorkspaceSession, ...revisions: number[]): string {
  let identity = identities.get(session);
  if (identity === undefined) {
    identity = nextIdentity++;
    identities.set(session, identity);
  }
  return JSON.stringify([identity, ...revisions]);
}

function requireCurrent(session: Session): void {
  if (session && !session.isCurrent()) throw new Error("Workspace session changed");
}

function metadataKey(profile: string, metadataProfile: string, table: string): string {
  return JSON.stringify([profile, metadataProfile, table]);
}

function openKey(profile: string, metadataProfile: string, table: string, exact?: Exact): string {
  return JSON.stringify([profile, metadataProfile, table, exact?.id ?? "", exact?.version ?? 0]);
}

function recordNavigation(tablePath: string, session: Session): NavigationMode | Promise<NavigationMode> {
  if (!session) return tablesApi.getRecordNavigation(tablePath).then((config) => config.effective);
  const existing = navigation.get(tablePath);
  if (existing && "pending" in existing) return existing.pending;
  if (existing && existing.expiresAt > Date.now()) return existing.mode;

  const pending = tablesApi.getRecordNavigation(tablePath).then(({ effective }) => {
    if (session.isCurrent() && navigation.get(tablePath) === entry) {
      navigation.set(tablePath, { mode: effective, expiresAt: Date.now() + 60_000 });
    }
    return effective;
  }).finally(() => {
    if (navigation.get(tablePath) === entry) navigation.delete(tablePath);
  });
  const entry = { pending };
  navigation.delete(tablePath);
  navigation.set(tablePath, entry);
  if (navigation.size > 32) navigation.delete(navigation.keys().next().value!);
  return pending;
}

export function invalidateRecordNavigation(tablePath?: string): void {
  if (tablePath === undefined) navigation.clear();
  else navigation.delete(tablePath);
  openCache.invalidate(tablePath === undefined ? undefined : (key) => {
    const [profile, , table] = JSON.parse(key);
    return `${profile}/${table}` === tablePath;
  });
}

async function loadMetadata(session: Session, profile: string, metadataProfile: string, table: string, { force }: FetchOptions): Promise<RecordMetadata> {
  requireCurrent(session);
  let complete = true;
  const [structure, details, scripts, validation, columnInfo, carryRules, interactions] = await Promise.all([
    tablesApi.getTableStructure(metadataProfile, table).catch(() => { complete = false; return { columns: [] }; }),
    (session ? session.profileDetails(metadataProfile).fetch({ force }) : workspaceApi.getProfileDetails(metadataProfile))
      .catch(() => { complete = false; return null; }),
    scriptsApi.getTableScripts(profile, table).catch(() => { complete = false; return { scripts: [] }; }),
    validationApi.getTableValidation(profile, table).catch(() => { complete = false; return { fields: [] }; }),
    tablesApi.getTableColumnInfo(profile, table, metadataProfile).catch((): ColumnInfo[] => { complete = false; return []; }),
    tablesApi.getCarryRules(profile, table),
    interactionsApi.getTableInteractions(profile, table).then(({ rules }) => rules)
      .catch((): TableInteractionRule[] => { complete = false; return []; }),
  ]);
  requireCurrent(session);
  const tableDetail = details?.tables?.find((candidate: { name: string }) => candidate.name === table);
  const hasLedger = (tableDetail?.columns ?? []).some((column: any) =>
    String(column.field_type ?? column.fieldType ?? "").trim().toUpperCase() === "ACCOUNTING")
    || Object.values(tableDetail?.column_behaviors ?? {}).some((behavior: any) =>
      String(behavior.generated_from ?? "").toLowerCase() === "accounting");
  const parsedScripts = formScriptsFromResponse(scripts);
  const rawValidations: FieldValidation[] = validation.fields ?? validation.validations ?? [];
  const parsedColumnInfo = columnInfo ?? [];
  const cols: any[] = structure.columns ?? structure.table_structure?.columns ?? [];
  // The link field already shows all its display columns, so they get no rows of their own here.
  const fieldDefs = layOutMoneyFields(
    buildRecordFieldDefinitions(cols, details, table, parsedScripts, parsedColumnInfo)
      .filter((def) => !def.dataKey.startsWith("__link_display_")),
    structure,
  );
  const fieldValidations = buildFormValidationSet(fieldDefs, rawValidations).perField;
  const childReferenceFields: number[] = [];
  fieldDefs.forEach((def, idx) => {
    if (def.childReference) childReferenceFields.push(idx);
  });
  const quantityLedgerFields: number[] = [];
  const serverOwnedFields: number[] = [];
  try {
    const behaviors: Record<string, any> = tableDetail?.column_behaviors ?? tableDetail?.columnBehaviors ?? {};
    const quantityNames = new Set<string>(
      (tableDetail?.columns ?? structure.columns ?? [])
        .filter((c: any) => c.quantity_ledger ?? c.quantityLedger)
        .map((c: any) => c.name),
    );
    fieldDefs.forEach((def, idx) => {
      if (quantityNames.has(def.dataKey)) quantityLedgerFields.push(idx);
      const beh: any = behaviors[def.dataKey];
      if (def.isComputed || (def.linkedValue && !def.linkedValue.overridable) || def.fixedCurrency || (beh?.generated_from?.includes(".") && !isExchangeRateField(def))) serverOwnedFields.push(idx);
    });
  } catch {}
  const metadata: RecordMetadata = {
    key: metadataKey(profile, metadataProfile, table), complete, structure, details,
    scripts: parsedScripts,
    rawValidations,
    columnInfo: parsedColumnInfo,
    carry: { effective: carryRules.effective, defaults_changed: carryRules.defaults_changed },
    accountingTable: accountingTables(details, profile).find((candidate) => candidate.name === table),
    hasLedger,
    currencySources: currencySourcesOf(structure),
    interactions,
    moneyCurrencies: moneyCurrenciesOf(structure),
    isGlobal: Boolean(tableDetail?.global),
    ownerProfile: tableDetail?.global ? tableDetail.profile_name ?? tableDetail.profileName ?? profile : profile,
    fieldDefs,
    fieldValidations,
    childReferenceFields,
    quantityLedgerFields,
    serverOwnedFields,
  };
  if (!complete) throw new Incomplete(metadata);
  return metadata;
}

// Return partial results to the active editor without keeping them in either cache.
class Incomplete<T> {
  constructor(readonly value: T) {}

  static recover<T>(error: unknown): T {
    if (error instanceof Incomplete) return error.value;
    throw error;
  }
}

export function fetchTableMetadata(session: Session, schemaRevision: number, profile: string, metadataProfile: string, table: string, options: FetchOptions = {}): Promise<RecordMetadata> {
  const load = () => loadMetadata(session, profile, metadataProfile, table, options);
  const pending = session?.isCurrent()
    ? metadataCache.getOrFetch(scope(session, schemaRevision), metadataKey(profile, metadataProfile, table), load, options)
    : load();
  return pending.catch(Incomplete.recover<RecordMetadata>);
}

export function peekTableMetadata(session: Session, schemaRevision: number, profile: string, metadataProfile: string, table: string): RecordMetadata | undefined {
  if (session?.isCurrent()) return metadataCache.peekReady(scope(session, schemaRevision), metadataKey(profile, metadataProfile, table));
}

async function loadSelectedRecord(session: Session, profile: string, table: string, mode: NavigationMode, exact?: Exact) {
  requireCurrent(session);
  if (exact?.version) return recordsApi.getRecordVersion(profile, table, exact.id, exact.version);
  if (exact?.id) return recordsApi.getRecordForNavigation(profile, table, exact.id, mode);
  return recordsApi.getLastRecord(profile, table, mode);
}

async function loadTableOpen(session: Session, schemaRevision: number, profile: string, metadataProfile: string, table: string, exact?: Exact, options?: FetchOptions): Promise<PrefetchedTableOpen> {
  requireCurrent(session);
  const mode = recordNavigation(`${profile}/${table}`, session);
  const record = (navigationMode: NavigationMode) => loadSelectedRecord(session, profile, table, navigationMode, exact);
  const [navigationMode, loaded, metadata] = await Promise.all([
    mode,
    exact?.version
      ? recordsApi.getRecordVersion(profile, table, exact.id, exact.version)
      : typeof mode === "string" ? record(mode) : mode.then(record),
    fetchTableMetadata(session, schemaRevision, profile, metadataProfile, table, options),
  ]);
  requireCurrent(session);
  const linkRecords: Record<string, any> = {};
  const fields = metadata.fieldDefs;
  const form = createEmptyFormState(profile, table, fields);
  const row = loaded.row ?? loaded.data ?? loaded;
  const data = row?.data ?? row ?? {};
  fields.forEach((field, index) => {
    if (!field.childReference) form.values[index] = data[field.dataKey] != null
      ? String(data[field.dataKey]) : "";
  });
  form.resolvedLinks = recordResolvedLinks(loaded);
  hydrateSavedLinks(form);
  const links = new Map(pendingLinkHydrations(form).map((link) => [`${link.tableName}\0${link.id}`, link]));
  await Promise.all([...links].map(async ([key, { tableName, id }]) => {
    try { linkRecords[key] = await recordsApi.getRecord(profile, tableName, id); } catch {}
  }));
  requireCurrent(session);
  const result = { navigationMode, metadata, loaded, linkRecords };
  if (!metadata.complete) throw new Incomplete(result);
  return result;
}

export function prefetchTableOpen(session: Session, profile: string, metadataProfile: string, table: string, exact?: Exact): void {
  if (!session?.isCurrent()) return;
  const { recordDataRevision, schemaRevision } = useWorkspace.getState();
  void openCache.prefetch(scope(session, recordDataRevision, schemaRevision), openKey(profile, metadataProfile, table, exact),
    () => loadTableOpen(session, schemaRevision, profile, metadataProfile, table, exact));
}

export function peekPrefetchedTableOpen(session: Session, recordDataRevision: number, schemaRevision: number, profile: string, metadataProfile: string, table: string, exact?: Exact): PrefetchedTableOpen | undefined {
  if (session?.isCurrent()) {
    return openCache.peekReady(scope(session, recordDataRevision, schemaRevision), openKey(profile, metadataProfile, table, exact));
  }
}

export function loadOrJoinTableOpen(session: Session, recordDataRevision: number, schemaRevision: number, profile: string, metadataProfile: string, table: string, exact?: Exact, options?: FetchOptions): Promise<PrefetchedTableOpen> {
  const load = () => loadTableOpen(session, schemaRevision, profile, metadataProfile, table, exact, options);
  const pending = session?.isCurrent()
    ? openCache.getOrFetch(scope(session, recordDataRevision, schemaRevision), openKey(profile, metadataProfile, table, exact), load, options)
    : load();
  return pending.catch(Incomplete.recover<PrefetchedTableOpen>);
}

export function prefetchTableMetadata(session: Session, profile: string, metadataProfile: string, table: string): void {
  if (!session?.isCurrent()) return;
  const { schemaRevision } = useWorkspace.getState();
  void metadataCache.prefetch(scope(session, schemaRevision), metadataKey(profile, metadataProfile, table),
    () => loadMetadata(session, profile, metadataProfile, table, {}));
}

export function prefetchProfileMetadata(session: Session, profile: string): void {
  if (!session?.isCurrent()) return;
  void session.tableCatalog(profile).fetch().catch(() => {});
  void session.profileDetails(profile).fetch().catch(() => {});
}

export function clearRecordPrefetch(): void {
  invalidateRecordNavigation();
  metadataCache.clear();
  openCache.clear();
}
