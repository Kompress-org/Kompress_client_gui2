import { LinkMode, linkModeFromSelect, linkModeLabelKey, linkedValueModeLabelKey } from "@/tables/lib/linkMode";
import { MoneyConversionFields } from "@/tables/components/MoneyConversionFields";
import { generatedRateFields, currencyColumns, invalidRateReference, rateDraft, rates, ratesByOwner, stageRate, type RateDraft } from "@/tables/lib/rateGroups";
import { ConvertedLedgerTargets, LedgerPushTargets, LedgerPushToggle, LedgerRoleField, ledgerPushOptions, POSTABLE_TYPES, pushWithoutLedger, type BooleanLedger } from "@/tables/components/LedgerPostingFields";
import { PageLayout } from "@/shared/layout/PageLayout";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { BlueprintSource } from "@/tables/lib/blueprintDraft";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { exchangeRatesApi } from "@/modules/exchange_rates/api";
import { workspaceApi } from "@/workspace/api";
import { tablesApi } from "@/tables/api";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { ACCOUNTING_MODULE, EXCHANGE_RATES_MODULE, moduleAllowsFieldType, moduleScope } from "@/modules/shared/modules";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Badge } from "@/shared/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Checkbox } from "@/shared/ui/checkbox";
import { ArrowUp, ArrowDown, CheckCircle2, X } from "lucide-react";
import { toast } from "sonner";
import { hasValidTableNameSyntax } from "@/tables/lib/tableNames";
import { hasValidColumnDisplayNameBoundary } from "@/tables/lib/columnDisplayNames";
import { showErrorDialog } from "@/shared/utils/errorDialog";
import { emptyPerRowCurrency, PER_ROW_CURRENCY, PerRowCurrencyFields, rowCurrencyDefinition, type PerRowCurrency } from "@/tables/components/PerRowCurrencyFields";
import { nonnegativeLedgerColumns } from "@/tables/lib/physicalDefinition";
import { OwnerLinkField } from "@/tables/components/OwnerLinkField";
import { ManagedTableKind } from "@/shared/utils/protocolEnums";
import { ownerLinks, isLinkedValueType, currencySourceTablesFromDetails, ledgerTargetTablesFromDetails, linkTargetsFromCatalog, projectionLinkFromColumn, projectionLinksFromColumns, projectionSourceTablesFromDetails, type LedgerTargetTable, type ProjectionSourceTable } from "@/tables/lib/linkProjections";
import { MessageDialog } from "@/shared/layout/MessageDialog";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Hint } from "@/shared/ui/hint";

const TYPE_DISPLAY_ORDER = [
  "text",
  "boolean",
  "money",
  "account",
  "accounting",
  "int",
  "bigint",
  "numeric",
  "temporal",
  "duration",
  "period",
  "phone",
  "iban",
  "email_address",
  "credit_card",
  "gtin",
  "link",
  "enum_ledger",
  "from",
];

const PROFILE_ONLY_TYPES = ["account", "accounting", "exchange_rate"];
const ACCOUNTING_TYPES = ["account", "accounting", "account_group", "account_balance_side", "account_statement_class", "account_currency", "account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss", "account_revaluation_policy", "account_revaluation_source", "account_revaluation_period", "accounting_payment_method"];

function isAutomaticallyIndexedFieldType(fieldType: unknown) {
  const normalized = String(fieldType ?? "").trim().toLowerCase();
  return normalized === "account" || normalized === "link" || normalized.startsWith("link(");
}

export default function BuilderPage() {
  const location = useLocation();
  return <TableBuilder key={location.key} initialSource={location.state?.blueprintSource} tableIndex={location.state?.blueprintTableIndex} />;
}

function TableBuilder({ initialSource, tableIndex }: { initialSource?: BlueprintSource; tableIndex?: number }) {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const navigate = useNavigate();
  const [blueprintSource, setBlueprintSource] = useState(initialSource);
  const [blueprintError, setBlueprintError] = useState("");
  const [generatedIndexes, setGeneratedIndexes] = useState<string[]>([]);
  const [tableName, setTableName] = useState("");
  const [profile, setProfile] = useState(ws.selectedProfile || "");
  const [global, setGlobal] = useState(false);
  const [newProfile, setNewProfile] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const targetModuleScope = moduleScope(global ? "global" : newProfile ? newProfileName : profile);
  const modules = useModuleConfiguration(targetModuleScope);
  const accountingEnabled = modules.configuration ? modules.configuration.effective_modules.includes(ACCOUNTING_MODULE) : !modules.canInspect;
  const ratesEnabled = modules.configuration ? modules.configuration.effective_modules.includes(EXCHANGE_RATES_MODULE) : !modules.canInspect;
  const [accountingCurrency, setAccountingCurrency] = useState("EUR");
  const [tableCurrency, setTableCurrency] = useState("");
  const [rateSource, setRateSource] = useState("");
  const [foreignCurrencies, setForeignCurrencies] = useState<string[]>([]);
  const [rowDisplayColumns, setRowDisplayColumns] = useState<string[]>([]);
  const [columns, setColumns] = useState<any[]>([]);
  const [generatedAliases, setGeneratedAliases] = useState<Record<string, string>>({});
  const [pendingName, setPendingName] = useState("");
  const [pendingType, setPendingType] = useState("text");
  const [pendingGroupType, setPendingGroupType] = useState("");
  const [pendingLinkMode, setPendingLinkMode] = useState<LinkMode>(LinkMode.Lookup);
  const [pendingLinkTarget, setPendingLinkTarget] = useState("");
  const [pendingEnumOptions, setPendingEnumOptions] = useState("");
  const [pendingFromLink, setPendingFromLink] = useState("");
  const [pendingFromSource, setPendingFromSource] = useState("");
  const [pendingFromMode, setPendingFromMode] = useState<LinkMode>(LinkMode.Lookup);
  const [pendingFromOverridable, setPendingFromOverridable] = useState(false);
  const [pendingCurrency, setPendingCurrency] = useState("");
  const conversionCurrency = newProfile ? accountingCurrency : modules.configuration?.accounting_currency ?? "";
  const [pendingConversion, setPendingConversion] = useState<RateDraft | null>(null);
  const [pendingPush, setPendingPush] = useState(false);
  const [pendingPerRow, setPendingPerRow] = useState<PerRowCurrency | null>(null);
  const [pendingIndexed, setPendingIndexed] = useState(false);
  const [pendingQuantityLedger, setPendingQuantityLedger] = useState(false);
  const [allowNegative, setAllowNegative] = useState(false);
  const [pendingBooleanLedger, setPendingBooleanLedger] = useState<BooleanLedger>(0);
  const [pendingRequired, setPendingRequired] = useState(false);
  const [pendingUnique, setPendingUnique] = useState(false);
  const [pendingRounded, setPendingRounded] = useState(false);
  const [pendingAccountingNameColumn, setPendingAccountingNameColumn] = useState("");
  const [pendingAccountingDateColumn, setPendingAccountingDateColumn] = useState("");
  const [createdTable, setCreatedTable] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [types, setTypes] = useState<string[]>([]);
  const [typeMeta, setTypeMeta] = useState<Record<string, any>>({});
  const [typeGroups, setTypeGroups] = useState<Record<string, string[]>>({});
  const [ownerLink, setOwnerLink] = useState<string | null>(null);
  const [ownerTargets, setOwnerTargets] = useState<string[]>([]);
  const [ownerRates, setOwnerRates] = useState(() => ratesByOwner());
  const [linkTargets, setLinkTargets] = useState<string[]>([]);
  const [projectionSourceTables, setProjectionSourceTables] = useState<ProjectionSourceTable[]>([]);
  const [ledgerTargetTables, setLedgerTargetTables] = useState<LedgerTargetTable[]>([]);
  const [currencySourceTables, setCurrencySourceTables] = useState<ProjectionSourceTable[]>([]);
  const [rateSources, setRateSources] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<string[]>([]);
  const [sharedProfileName, setSharedProfileName] = useState("");
  const [currencyCodes, setCurrencyCodes] = useState<string[]>([]);

  useEffect(() => {
    loadBuilder();
  }, [session]);

  useEffect(() => {
    if (ws.selectedProfile && !profile && !global && !newProfile) {
      if (ws.selectedProfile === "global") setGlobal(true);
      else setProfile(ws.selectedProfile);
    }
  }, [ws.selectedProfile]);

  useEffect(() => {
    if (!global) return;
    if (PROFILE_ONLY_TYPES.includes(pendingGroupType)) setPendingGroupType("");
    else if (!(typeGroups[pendingType]?.length) && PROFILE_ONLY_TYPES.includes(pendingType)) setPendingType("text");
    else return;
    setPendingCurrency("");
  }, [global, pendingType, pendingGroupType, typeGroups]);

  useEffect(() => {
    let cancelled = false;
    const targetProfile = global || newProfile ? undefined : profile || ws.selectedProfile || undefined;
    setLinkTargets([]);
    setOwnerTargets([]);
    setOwnerRates(ratesByOwner());
    setProjectionSourceTables([]);
    setLedgerTargetTables([]);
    setCurrencySourceTables([]);
    if (!session) return;
    const detailsProfile = targetProfile || sharedProfileName;
    Promise.all([
      session.tableCatalog(targetProfile).fetch(),
      detailsProfile ? session.profileDetails(detailsProfile).fetch().catch(() => null) : Promise.resolve(null),
    ]).then(([catalog, details]) => {
      if (cancelled || !session.isCurrent()) return;
      const availableTargets = linkTargetsFromCatalog(catalog);
      setLinkTargets(availableTargets);
      setOwnerTargets(newProfile && !global ? [] : catalog
        .filter((target) => !!target.global === global && (target.table_kind ?? target.tableKind) === ManagedTableKind.Dynamic)
        .map((target) => String(target.name)));
      setProjectionSourceTables(projectionSourceTablesFromDetails(details, availableTargets));
      setOwnerRates(ratesByOwner(details));
      setLedgerTargetTables(ledgerTargetTablesFromDetails(details, availableTargets));
      setCurrencySourceTables(currencySourceTablesFromDetails(details, availableTargets));
      setPendingLinkTarget((current) => availableTargets.includes(current) ? current : "");
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [profile, global, newProfile, sharedProfileName, ws.selectedProfile, ws.schemaRevision, session]);

  useEffect(() => {
    if (!newProfile || !ratesEnabled) { setRateSources([]); return; }
    let cancelled = false;
    void exchangeRatesApi.listRateSources().then((response) => {
      if (cancelled) return;
      const sources: string[] = (response.sources ?? []).map((source: any) => String(source.id)).sort();
      setRateSources(sources);
      setRateSource((current) => sources.includes(current) ? current : sources[0] || "");
    }).catch((cause) => { if (!cancelled) showErrorDialog(translateError(cause)); });
    return () => { cancelled = true; };
  }, [newProfile, ratesEnabled, modules.revision]);

  useEffect(() => {
    if (!moduleAllowsFieldType(modules.configuration, pendingType)) { setPendingType("text"); setPendingGroupType(""); }
    else if (!moduleAllowsFieldType(modules.configuration, pendingGroupType)) setPendingGroupType("");
  }, [modules.configuration, pendingType, pendingGroupType]);

  async function loadBuilder() {
    if (!session) return;
    setBusy(true);
    try {
      const [typesRes, tree] = await Promise.all([
        session.columnTypes.fetch(),
        session.profileTree.fetch(),
      ]);
      if (!session.isCurrent()) return;
      const registry = typesRes as typeof typesRes & { column_types?: unknown[]; columnTypes?: unknown[] };
      const colTypes = registry.column_types ?? registry.columnTypes ?? [];
      const meta: Record<string, any> = {};
      const groups: Record<string, string[]> = {};
      const offered = new Set<string>();
      colTypes.forEach((t: any) => {
        const name = String(t.name ?? "").trim().toLowerCase();
        const catalogGroup = String(t.group ?? "").trim().toLowerCase();
        if (!name) return;
        meta[name] = t;
        if (!t.declarable) return;
        const group = ACCOUNTING_TYPES.includes(name) ? "accounting" : catalogGroup;
        offered.add(group || name);
        if (group) groups[group] = [...(groups[group] ?? []), name];
      });
      offered.add("from");
      if (groups.accounting) groups.accounting.sort((left, right) => ACCOUNTING_TYPES.indexOf(left) - ACCOUNTING_TYPES.indexOf(right));
      setTypeMeta(meta);
      setTypeGroups(groups);
      const currencies: string[] = (typesRes.currency_codes ?? typesRes.currencyCodes ?? []).map(String);
      setCurrencyCodes(currencies);
      if (currencies.length > 0 && !currencies.includes(accountingCurrency)) setAccountingCurrency(currencies[0]);
      setTypes(Array.from(offered).sort((left, right) => {
        const leftIndex = TYPE_DISPLAY_ORDER.indexOf(left);
        const rightIndex = TYPE_DISPLAY_ORDER.indexOf(right);
        if (leftIndex === -1 && rightIndex === -1) return left.localeCompare(right);
        if (leftIndex === -1) return 1;
        if (rightIndex === -1) return -1;
        return leftIndex - rightIndex;
      }));
      const profs: string[] = (tree.profiles ?? []).map((p: any) => p.name).sort();
      setProfiles(profs);
      setSharedProfileName(String(tree.shared_profile_name ?? tree.sharedProfileName ?? ""));
      if (!initialSource && !profile && profs[0]) setProfile(profs[0]);
      if (initialSource && tableIndex !== undefined) {
        const draft = await workspaceApi.blueprintTableDraft(initialSource.filePath, tableIndex);
        if (!session.isCurrent()) return;
        const target = initialSource.target || ws.selectedProfile || profs[0] || "";
        setTableName(draft.tableName);
        setGlobal(draft.global);
        setProfile(target === "global" ? "" : target);
        setNewProfile(!draft.global && !profs.includes(target));
        setNewProfileName(target === "global" ? "" : target);
        setColumns(draft.columns);
        setOwnerLink(draft.ownerLinkColumn);
        setGeneratedAliases(draft.generatedAliases);
        setGeneratedIndexes(draft.generatedIndexes);
        setRowDisplayColumns(draft.rowDisplayColumns);
        const settings = initialSource.blueprint.profile;
        setAccountingCurrency(settings.accounting_currency || "EUR");
        setTableCurrency(initialSource.blueprint.tables[tableIndex].default_currency || "");
        setRateSource(settings.enabled_rate_sources?.[0] || "");
        setForeignCurrencies([...new Set<string>((settings.foreign_currency_defaults ?? []).map((entry: any) => String(entry.currency)))]);
      }
    } catch (e: any) {
      if (!session.isCurrent()) return;
      const message = translateError(e);
      if (initialSource) setBlueprintError(message);
      else showErrorDialog(message);
    } finally { if (session.isCurrent()) setBusy(false); }
  }

  async function returnToBlueprint() {
    if (!blueprintSource || !await confirmDiscardUnsavedChanges()) return;
    navigate(blueprintSource.returnTo, { state: { blueprintSource } });
  }

  function stageColumn() {
    setCreatedTable(null);
    const selectedType = pendingType.trim().toLowerCase();
    const t = (typeGroups[selectedType]?.length ? pendingGroupType : selectedType).trim().toLowerCase();
    if (!t) { showErrorDialog(tr("schema-err-both-name-type")); return; }
    if (!moduleAllowsFieldType(modules.configuration, t)) { showErrorDialog(tr("modules-type-unavailable")); return; }
    const meta = typeMeta[t] ?? {};
    const isProjection = isLinkedValueType(t);
    const isCompound = !!meta.compound;
    const automaticallyIndexed = isAutomaticallyIndexedFieldType(t);
    const name = isCompound ? t : pendingName.trim();
    if (!hasValidColumnDisplayNameBoundary(name)) {
      showErrorDialog(tr("msg-the-alias-is-empty-too-long-or-contains-unsupported-cha")); return;
    }
    if (columns.some((c) => c.name === name)) { showErrorDialog(tr("dynamic-column-name-is-already-in-the-draft", { name: name })); return; }
    const options = pendingEnumOptions.split(",").map((option) => option.trim()).filter(Boolean).join(", ");
    const fieldType = t === "enum_ledger" ? `enum_ledger(${options})` : t === "link" ? (pendingLinkTarget ? `link(${pendingLinkTarget})` : "") : isProjection ? "" : t;
    if (t === "link" && (!pendingLinkTarget || pendingLinkTarget === tableName)) { showErrorDialog(tr("msg-choose-another-table-as-the-link-target")); return; }
    if (t === "enum_ledger" && !options) { showErrorDialog(tr("builder-enum-needs-options")); return; }
    if (isProjection && (!stagedLinkColumns.some((column) => column.name === pendingFromLink) || !pendingFromSourceColumns.some((column) => column.name === pendingFromSource))) { showErrorDialog(tr("builder-from-needs-link-source")); return; }
    const currency = pendingCurrency.trim().toUpperCase();
    const requiresCurrency = !!meta.requires_currency || !!meta.requiresCurrency;
    if (requiresCurrency && currency && (currency.length !== 3 || !/^[A-Z]{3}$/.test(currency))) { showErrorDialog(tr("msg-money-and-accounting-columns-require-a-three-letter-cur")); return; }
    if (pendingPerRow?.link && !pendingPerRow.source) { showErrorDialog(tr("builder-currency-source-required")); return; }
    const standalone = t === "exchange_rate";
    const draft = standalone ? pendingConversion ?? rateDraft(conversionCurrency, requiredDates[0], ownerGroups[0])
      : t === "money" ? pendingConversion : null;
    if (draft && (!ratesEnabled || global)) { showErrorDialog(tr("modules-type-unavailable")); return; }
    const stagedRate = draft && stageRate(draft, standalone, name, currency || tableCurrency || conversionCurrency,
      pendingPerRow ? pendingPerRow.column.trim() || "currency" : "", columns, ownerGroups, requiredDates);
    if (stagedRate?.issue) { showErrorDialog(tr(stagedRate.issue)); return; }
    const conversion = stagedRate?.conversion ?? null;
    if (!requiresCurrency && currency) { showErrorDialog(tr("msg-only-money-and-accounting-columns-take-a-currency")); return; }
    const allowsQL = meta.allows_quantity_ledger ?? meta.allowsQuantityLedger ?? true;
    const postable = !global && POSTABLE_TYPES.has(t) && !pendingQuantityLedger && !pendingBooleanLedger;
    if (!isProjection && pendingQuantityLedger && !allowsQL) { showErrorDialog(tr("dynamic-value1-columns-cannot-post-to-the-quantity-ledger", { value1: t.toUpperCase() })); return; }
    const added = {
      name, field_type: fieldType, link_mode: t === "link" ? pendingLinkMode : LinkMode.Lookup, linked_value: isProjection ? { link_column: pendingFromLink, source_column: pendingFromSource, mode: pendingFromMode, overridable: pendingFromMode === LinkMode.Copied && pendingFromOverridable } : null, indexed: !isProjection && !isCompound && !automaticallyIndexed && !pendingIsUnique && pendingIndexed, quantity_ledger: !isProjection && pendingQuantityLedger, allow_negative_balance: allowNegative, boolean_ledger: isProjection ? 0 : pendingBooleanLedger, required: !isCompound && pendingRequired, unique: pendingIsUnique, rounded: !isProjection && requiresCurrency && pendingRounded, currency: isProjection ? "" : currency,
      compound: isCompound, generated_columns: meta.generated_columns ?? meta.generatedColumns ?? [],
      conversion,
      pushes: postable && pendingPush, ledger_postings: [],
      row_currency: requiresCurrency && !isProjection && pendingPerRow ? rowCurrencyDefinition(pendingPerRow) : null,
      accounting: t === "accounting" && (pendingAccountingNameColumn || pendingAccountingDateColumn)
        ? { name_column: pendingAccountingNameColumn, tax_point_date_column: pendingAccountingDateColumn }
        : null,
    };
    setColumns((prev) => [...prev, ...(stagedRate?.rate ? [stagedRate.rate] : []), ...(standalone ? [] : [added])]);
    setPendingName(""); setPendingLinkMode(LinkMode.Lookup); setPendingLinkTarget(""); setPendingEnumOptions(""); setPendingFromLink(""); setPendingFromSource(""); setPendingFromMode(LinkMode.Lookup); setPendingFromOverridable(false); setPendingCurrency(""); setPendingPerRow(null); setPendingConversion(null); setPendingPush(false); setPendingIndexed(false); setPendingQuantityLedger(false); setPendingBooleanLedger(0); setPendingRequired(false); setPendingUnique(false); setPendingRounded(false); setPendingAccountingNameColumn(""); setPendingAccountingDateColumn(""); toast.success(tr("msg-column-staged"));
  }

  /** Stages a link column to `target`, for a ledger push that needs one. */
  function addLinkColumn(target: string): string {
    const taken = new Set(columns.map((column) => column.name));
    let name = target;
    for (let suffix = 2; taken.has(name); suffix++) name = `${target}_${suffix}`;
    const meta = typeMeta.link ?? {};
    setColumns((prev) => [...prev, {
      name, field_type: `link(${target})`, link_mode: LinkMode.Copied, linked_value: null, indexed: false, quantity_ledger: false, boolean_ledger: 0, required: false, unique: false, rounded: false, currency: "",
      compound: false, generated_columns: meta.generated_columns ?? meta.generatedColumns ?? [], conversion: null, ledger_postings: [], row_currency: null,
    }]);
    return name;
  }

  function generatedColumnsFor(column: any) {
    const fieldType = String(column.field_type ?? "").toLowerCase();
    const baseType = fieldType.split("(", 1)[0];
    const generated: any[] = column.generated_columns ?? typeMeta[baseType]?.generated_columns ?? typeMeta[baseType]?.generatedColumns ?? [];
    const defaultPrefix = `${baseType}_`;
    return generated.filter((generatedColumn) => {
      if (baseType !== "accounting") return true;
      const generatedName = String(generatedColumn.name ?? "");
      if (generatedName === "name" && column.accounting?.name_column) return false;
      if (generatedName === "tax_point_date" && column.accounting?.tax_point_date_column) return false;
      return true;
    }).map((generatedColumn) => {
      const generatedName = String(generatedColumn.name ?? "");
      const resolvedName = generatedName.startsWith(defaultPrefix) ? `${column.name}_${generatedName.slice(defaultPrefix.length)}` : generatedName;
      const alias = generatedAliases[resolvedName]?.trim();
      return { ...generatedColumn, source_name: resolvedName, name: alias || resolvedName };
    }).filter((generatedColumn) => generatedColumn.name);
  }

  function aliasableGeneratedColumnsFor(column: any) {
    const generated = generatedColumnsFor(column).map((candidate) => ({
      source: candidate.source_name ?? candidate.name,
      fieldType: candidate.field_type ?? candidate.fieldType ?? "",
    }));
    if (String(column.field_type).toLowerCase() === "accounting" && !generated.some((candidate) => candidate.source === "account")) {
      generated.push({ source: "account", fieldType: "account" });
    }
    generated.push(...generatedRateFields(column, groups));
    return generated;
  }

  function setGeneratedAlias(source: string, alias: string) {
    const previousName = generatedAliases[source]?.trim() || source;
    const nextName = alias.trim() || source;
    setGeneratedAliases((current) => ({ ...current, [source]: alias }));
    setRowDisplayColumns((current) => current.map((name) => name === previousName ? nextName : name));
    setGeneratedIndexes((current) => current.map((name) => name === previousName ? nextName : name));
  }

  function rowDisplayNamesFor(draftColumns: any[]) {
    const names: string[] = [];
    draftColumns.forEach((column) => {
      if (!column.compound) names.push(column.name);
      const baseType = String(column.field_type ?? "").toLowerCase();
      const generatedNames = generatedColumnsFor(column).map((generatedColumn) => generatedColumn.name);
      names.push(...generatedNames);
      names.push(...generatedRateFields(column, groups)
        .map(({ source }) => generatedAliases[source]?.trim() || source));
      if (baseType === "accounting" && !generatedColumnsFor(column).some((generatedColumn) => generatedColumn.source_name === "account")) names.push(generatedAliases.account?.trim() || "account");
    });
    return Array.from(new Set(names));
  }

  function toggleRowDisplay(name: string) {
    if (name === "id") {
      setRowDisplayColumns([]);
      return;
    }
    setRowDisplayColumns((current) => current.includes(name) ? current.filter((column) => column !== name) : [...current, name]);
  }

  function removeColumn(index: number) {
    const removedColumn = columns[index];
    if (removedColumn.exchange_rate && columns.some(c => c.conversion?.rate_column === removedColumn.name)) {
      showErrorDialog(tr("builder-rate-in-use")); return;
    }
    const removedAliasSources = aliasableGeneratedColumnsFor(removedColumn).map((candidate) => candidate.source);
    const removedNames = new Set(
      columns.filter((column, columnIndex) => columnIndex === index || projectionLinkFromColumn(column) === removedColumn.name).map((column) => column.name),
    );
    const nextColumns = columns
      .filter((column, columnIndex) => columnIndex !== index && projectionLinkFromColumn(column) !== removedColumn.name)
      .map((column) => {
        if (!column.accounting) return column;
        const nameColumn = removedNames.has(column.accounting.name_column) ? "" : column.accounting.name_column;
        const dateColumn = removedNames.has(column.accounting.tax_point_date_column) ? "" : column.accounting.tax_point_date_column;
        return {
          ...column,
          accounting: nameColumn || dateColumn ? { name_column: nameColumn, tax_point_date_column: dateColumn } : null,
        };
      });
    const available = new Set(rowDisplayNamesFor(nextColumns));
    setColumns(nextColumns);
    if (ownerLink !== null && removedNames.has(ownerLink)) setOwnerLink(null);
    if (removedColumn.name === pendingFromLink) { setPendingFromLink(""); setPendingFromSource(""); }
    if (removedNames.has(pendingAccountingNameColumn)) setPendingAccountingNameColumn("");
    if (removedNames.has(pendingAccountingDateColumn)) setPendingAccountingDateColumn("");
    const retainedAliasSources = new Set(nextColumns.flatMap(aliasableGeneratedColumnsFor).map(({ source }) => source));
    setGeneratedAliases((current) => Object.fromEntries(Object.entries(current).filter(([source]) => !removedAliasSources.includes(source) || retainedAliasSources.has(source))));
    setRowDisplayColumns((current) => current.filter((column) => available.has(column)));
    setGeneratedIndexes((current) => current.filter((column) => available.has(column)));
  }

  function toggleColumnIndex(index: number) {
    setColumns((current) => current.map((column, columnIndex) => {
      if (columnIndex !== index || column.compound || column.unique || isAutomaticallyIndexedFieldType(column.field_type)) return column;
      return { ...column, indexed: !column.indexed };
    }));
  }

  async function create() {
    setCreatedTable(null);
    if (!hasValidTableNameSyntax(tableName.trim())) { showErrorDialog(tr("msg-invalid-or-reserved-table-name")); return; }
    const effProfile = global ? "" : newProfile ? newProfileName.trim() : profile.trim();
    if (!global && (!effProfile || effProfile === "global" || !/^[a-z][a-z0-9_]*$/.test(effProfile))) { showErrorDialog(tr("msg-choose-or-enter-a-valid-profile-name")); return; }
    if (columns.length === 0) { showErrorDialog(tr("msg-add-at-least-one-column")); return; }
    const invalid = invalidRateReference(columns, ownerGroups);
    if (invalid) { showErrorDialog(tr(invalid)); return; }
    const noLedger = pushWithoutLedger(columns);
    if (noLedger) { showErrorDialog(tr("builder-push-pick-ledger", { name: noLedger })); return; }
    const acctCurr = accountingCurrency.trim().toUpperCase();
    if (newProfile && accountingEnabled && (acctCurr.length !== 3 || !/^[A-Z]{3}$/.test(acctCurr))) { showErrorDialog(tr("msg-a-new-profile-requires-a-three-letter-accounting-curren")); return; }
    if (modules.loading || modules.error) { showErrorDialog(modules.error || tr("msg-loading")); return; }
    if (columns.some((column) => !moduleAllowsFieldType(modules.configuration, String(column.field_type ?? "")))) {
      showErrorDialog(tr("modules-type-unavailable")); return;
    }
    if (global && columns.some((c) => ["account","accounting"].includes((c.field_type ?? "").toLowerCase()))) { showErrorDialog(tr("msg-shared-tables-cannot-contain-profile-accounting-column-")); return; }
    const aliases = generatedAliasRows.flatMap(({ source }) => {
      const alias = generatedAliases[source] ?? "";
      return alias && alias !== source ? [{ generated_name: source, alias }] : [];
    });
    const invalidAlias = aliases.find(({ alias }) => !hasValidColumnDisplayNameBoundary(alias));
    if (invalidAlias) { showErrorDialog(tr("msg-the-alias-is-empty-too-long-or-contains-unsupported-cha")); return; }
    setBusy(true);
    try {
      const res = await tablesApi.createTable({
        table_name: tableName.trim(),
        columns: columns.map((c) => c.linked_value ? { name: c.name, linked_value: c.linked_value, required: c.required } : { name: c.name, field_type: c.field_type, link_mode: c.link_mode, quantity_ledger: c.quantity_ledger, currency: c.currency, required: c.required, unique: c.unique, rounding: c.rounded ? 1 as const : 0 as const, boolean_ledger: c.boolean_ledger, row_currency: c.row_currency ?? undefined, conversion: c.conversion ?? undefined, exchange_rate: c.exchange_rate ?? undefined, ledger_postings: c.ledger_postings?.length ? c.ledger_postings : undefined, accounting: c.accounting ?? undefined }),
        indexes: [...new Set([...columns.filter((c) => c.indexed).map((c) => c.name), ...generatedIndexes])],
        profile_name: effProfile,
        row_display_columns: rowDisplayColumns,
        accounting_currency: !global && newProfile && (accountingEnabled || ratesEnabled) ? acctCurr : tableCurrency,
        global,
        rate_source_id: newProfile && ratesEnabled ? rateSource.trim().toLowerCase() : "",
        foreign_currencies: newProfile && ratesEnabled ? foreignCurrencies : [],
        generated_aliases: aliases,
      }, ownerLink, nonnegativeLedgerColumns(columns));
      if (res.success) {
        if (session && !session.isCurrent()) return;
        session?.invalidateAll();
        useWorkspace.getState().bumpSchemaRevision();
        const name = tableName.trim();
        if (blueprintSource && tableIndex !== undefined) {
          setBlueprintSource({ ...blueprintSource, target: global ? blueprintSource.target : effProfile,
            created: { ...blueprintSource.created, [tableIndex]: { name, profile: effProfile, global } } });
        }
        setOwnerLink(null);
        setColumns([]); setGeneratedAliases({}); setGeneratedIndexes([]); setRowDisplayColumns([]); setTableName(""); setCreatedTable(name);
      } else showErrorDialog(res.sql || tr("ui-the-backend-refused-the-table"));
    } catch (e: any) { showErrorDialog(translateError(e)); } finally { setBusy(false); }
  }

  const groups = rates(columns);
  const rowDisplayCandidates = rowDisplayNamesFor(columns);
  const generatedAliasRows = columns.flatMap(aliasableGeneratedColumnsFor).filter((candidate, index, all) => all.findIndex((other) => other.source === candidate.source) === index);
  const visibleTypes = types.filter((type) => {
    if (type === "exchange_rate") return ratesEnabled && !global;
    const members = typeGroups[type] ?? [];
    const allowed = (member: string) => (!global || !PROFILE_ONLY_TYPES.includes(member)) && moduleAllowsFieldType(modules.configuration, member);
    return members.length ? members.some(allowed) : allowed(type);
  });
  const pendingGroupMembers = (typeGroups[pendingType] ?? []).filter((member) => (!global || !PROFILE_ONLY_TYPES.includes(member)) && moduleAllowsFieldType(modules.configuration, member));
  const pendingConcreteType = pendingGroupMembers.length ? pendingGroupType : pendingType;
  const pendingMeta = typeMeta[pendingConcreteType] ?? {};
  const stagedLinkColumns = projectionLinksFromColumns(columns);
  const ownerChoices = ownerLinks(columns, ownerTargets);
  const ownerGroups = ownerRates.get(ownerChoices.find((link) => link.name === ownerLink)?.target ?? "") ?? [];
  const resolvedColumnType = (column: any): string => {
    if (!column.linked_value) return String(column.field_type ?? "").trim().toLowerCase();
    const link = stagedLinkColumns.find((candidate) => candidate.name === column.linked_value.link_column);
    const source = projectionSourceTables
      .find((sourceTable) => sourceTable.name === link?.target)
      ?.columns.find((candidate) => candidate.name === column.linked_value.source_column);
    return String(source?.fieldType ?? "").trim().toLowerCase();
  };
  const accountingNameCandidates = columns
    .filter((column) => !column.compound && !column.exchange_rate)
    .filter((column) => {
      const effective = resolvedColumnType(column);
      return effective === "text" || (effective.startsWith("link(") && effective !== "link(ledger_accounts)");
    })
    .map((column) => column.name);
  const accountingDateCandidates = columns
    .filter((column) => !column.compound && resolvedColumnType(column) === "date")
    .map((column) => column.name);
  const requiredDates = columns.filter((column) => column.field_type === "date" && column.required).map((column) => column.name);
  const pendingPushOptions = ledgerPushOptions({ canPost: !global && POSTABLE_TYPES.has(pendingType), sourceType: pendingType,
    currency: pendingCurrency.trim().toUpperCase(), links: stagedLinkColumns, targetTables: ledgerTargetTables });
  const pendingFromLinkColumn = stagedLinkColumns.find((column) => column.name === pendingFromLink);
  const pendingFromSourceColumns = projectionSourceTables.find((sourceTable) => sourceTable.name === pendingFromLinkColumn?.target)?.columns ?? [];
  const pendingAutomaticallyIndexed = isAutomaticallyIndexedFieldType(pendingConcreteType);
  const pendingCanBeUnique = !isLinkedValueType(pendingType) && !!(pendingMeta.allows_unique ?? pendingMeta.allowsUnique)
    && !pendingQuantityLedger && !pendingBooleanLedger;
  const pendingIsUnique = pendingCanBeUnique && pendingUnique;
  const hasValidProjectionSource = stagedLinkColumns.some((column) => column.name === pendingFromLink)
    && pendingFromSourceColumns.some((column) => column.name === pendingFromSource);
  const canStageColumn = !busy && !modules.loading && !modules.error && moduleAllowsFieldType(modules.configuration, pendingConcreteType) && (!isLinkedValueType(pendingType) || hasValidProjectionSource);
  const availableForeignCurrencies = currencyCodes.filter((currency) =>
    currency !== accountingCurrency && !foreignCurrencies.includes(currency));

  let pendingProjectionSummary = "";
  if (stagedLinkColumns.length > 0 && pendingFromLink) {
    if (pendingFromSource) {
      pendingProjectionSummary = tr("builder-from-preview", { link: pendingFromLink, source: pendingFromSource });
    } else if (pendingFromSourceColumns.length === 0) {
      pendingProjectionSummary = tr("builder-from-no-source-columns");
    }
  }

  const pendingGroupLabel = pendingType === "gtin" ? tr("td-gtin-type") : pendingType === "accounting" ? tr("td-accounting-type") : tr("td-temporal-type");
  const pendingGroupPlaceholder = pendingType === "gtin" ? tr("td-choose-gtin-length") : pendingType === "accounting" ? tr("td-choose-accounting-type") : tr("td-choose-temporal-type");

  return (
    <PageLayout data-dirty={!!blueprintSource && (columns.length > 0 || !!tableName)}>
      <PageHeader
        title={tr("builder-create-table")}
        hint={["builder-create-description", !!blueprintSource && "blueprint-create-scope"]}
      />
      {blueprintSource && <div>
        <Button variant="outline" disabled={busy} onClick={returnToBlueprint}>{tr("blueprint-return")}</Button>
      </div>}
      {blueprintError && <ErrorAlert>{blueprintError}</ErrorAlert>}
      <Card>
        <CardHeader>
          <CardTitle>{tr("builder-table-details")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <Label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
              <Checkbox
                checked={global}
                onCheckedChange={(v) => {
                  setGlobal(!!v);
                  if (v) setNewProfile(false);
                  setPendingLinkTarget("");
                  setPendingEnumOptions("");
                }}
              />
              {tr("gui-shared-globally")}
            </Label>
            <Label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
              <Checkbox
                checked={newProfile}
                onCheckedChange={(v) => {
                  setNewProfile(!!v);
                  if (v) setGlobal(false);
                  setPendingLinkTarget("");
                  setPendingEnumOptions("");
                }}
              />
              {tr("gui-create-a-new-profile")}
            </Label>
          </div>
          <div className="layout-fields grid gap-4">
            {!global && !newProfile && (
              <div className="space-y-2">
                <Label>{tr("analytics-profile")}</Label>
                <Select value={profile} onValueChange={setProfile}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("analytics-profile")} />
                  </SelectTrigger>
                  <SelectContent>
                    {profiles.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {!global && newProfile && (
              <div className="space-y-2">
                <Label htmlFor="builder-profile-name">{tr("td-new-profile-name")}</Label>
                <Input
                  id="builder-profile-name"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder={tr("td-new-profile-name")}
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="builder-table-name">{tr("label-table-name")}</Label>
              <Input
                id="builder-table-name"
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                placeholder={tr("label-table-name")}
              />
            </div>
          </div>
          {(global || !newProfile || !accountingEnabled) && <div className="space-y-2">
            <Label>{tr("builder-table-currency")}</Label>
            <Select value={tableCurrency || "inherit"} onValueChange={(value) => setTableCurrency(value === "inherit" ? "" : value)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="inherit">{tr("builder-inherit-profile-currency")}</SelectItem>
                {currencyCodes.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>}
          {!global && newProfile && (accountingEnabled || ratesEnabled) && (
            <div className="layout-cards grid gap-5 border-t pt-6">
              {(accountingEnabled || ratesEnabled) && <div className="space-y-2">
                <Label>{tr("builder-accounting-currency")}</Label>
                <Select
                  value={accountingCurrency}
                  onValueChange={(currency) => {
                    setAccountingCurrency(currency);
                    setForeignCurrencies((current) => current.filter((candidate) => candidate !== currency));
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("builder-accounting-currency")} />
                  </SelectTrigger>
                  <SelectContent>
                    {currencyCodes.map((currency) => (
                      <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>}
              {ratesEnabled && <div className="space-y-2">
                <Label>{tr("gui-rate-source")}</Label>
                <Select value={rateSource} onValueChange={setRateSource}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("gui-rate-source")} />
                  </SelectTrigger>
                  <SelectContent>
                    {rateSources.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>}
              {ratesEnabled && <div className="space-y-2 col-span-full">
                <Label>{tr("gui-initial-foreign-currencies")}</Label>
                <Select
                  value=""
                  onValueChange={(currency) => setForeignCurrencies((current) => current.includes(currency) ? current : [...current, currency])}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("td-currency")} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableForeignCurrencies.map((currency) => (
                      <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {foreignCurrencies.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {foreignCurrencies.map((currency) => (
                      <Badge key={currency} variant="secondary" className="gap-1 font-normal">
                        {currency}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`${tr("common-remove")} ${currency}`}
                          onClick={() => setForeignCurrencies((current) => current.filter((candidate) => candidate !== currency))}
                        >
                          <X />
                        </Button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{tr("gui-stage-a-column")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="layout-fields grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="builder-column-name">{tr("gui-column-name")}</Label>
              <Input
                id="builder-column-name"
                value={pendingName}
                onChange={(e) => setPendingName(e.target.value)}
                placeholder={tr("gui-column-name")}
                disabled={pendingMeta.compound}
              />
            </div>
            <div className="space-y-2">
              <Label>{tr("td-column-type")}</Label>
              <Select
                value={pendingType}
                onValueChange={(value) => {
                  setPendingType(value);
                  setPendingConversion(null); setPendingPerRow(null);
                  setPendingGroupType("");
                  setPendingLinkTarget("");
                  setPendingEnumOptions("");
                  setPendingFromLink("");
                  setPendingFromSource("");
                  setPendingCurrency("");
                  setPendingIndexed(false);
                  setPendingQuantityLedger(false);
                  setPendingBooleanLedger(0);
                  setPendingRequired(false);
                  setPendingUnique(false);
                  setPendingRounded(false);
                  setPendingAccountingNameColumn("");
                  setPendingAccountingDateColumn("");
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={tr("td-choose-type")} />
                </SelectTrigger>
                <SelectContent>

                  {visibleTypes.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t === "exchange_rate" ? tr("builder-rate-selection") : t === "link" ? tr("td-fk-link") : isLinkedValueType(t) ? tr("builder-from-type") : t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {pendingGroupMembers.length > 0 && (
              <div className="space-y-2">
                <Label>{pendingGroupLabel}</Label>
                <Select
                  value={pendingGroupType}
                  onValueChange={(value) => {
                    setPendingGroupType(value);
                    setPendingIndexed(false);
                    setPendingUnique(false);
                    setPendingAccountingNameColumn("");
                    setPendingAccountingDateColumn("");
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={pendingGroupPlaceholder} />
                  </SelectTrigger>
                  <SelectContent>
                    {pendingGroupMembers.map((member) => (
                      <SelectItem key={member} value={member}>
                        {pendingType === "gtin" ? `GTIN-${member.replace(/^gtin_/, "")}` : member === "accounting_payment_method" ? tr("cash-rounding-payment-method-type") : member}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {pendingConcreteType === "accounting" && (
              <>
                <div className="space-y-2">
                  <Label>{tr("builder-accounting-name-column")}</Label>
                  <Select
                    value={pendingAccountingNameColumn || "__generate__"}
                    onValueChange={(value) => setPendingAccountingNameColumn(value === "__generate__" ? "" : value)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__generate__">{tr("builder-accounting-generate-name")}</SelectItem>
                      {accountingNameCandidates.map((columnName) => (
                        <SelectItem key={columnName} value={columnName}>{columnName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>{tr("builder-accounting-date-column")}</Label>
                  <Select
                    value={pendingAccountingDateColumn || "__generate__"}
                    onValueChange={(value) => setPendingAccountingDateColumn(value === "__generate__" ? "" : value)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__generate__">{tr("builder-accounting-generate-date")}</SelectItem>
                      {accountingDateCandidates.map((columnName) => (
                        <SelectItem key={columnName} value={columnName}>{columnName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
            {pendingType === "link" && (
              <div className="space-y-2">
                <Label>{tr("import-target-tables")}</Label>
                <Select value={pendingLinkTarget} onValueChange={setPendingLinkTarget}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("import-target-tables")} />
                  </SelectTrigger>
                  <SelectContent>
                    {linkTargets.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Label>{tr("link-mode")}</Label>
                <Select value={String(pendingLinkMode)} onValueChange={(value) => setPendingLinkMode(linkModeFromSelect(value))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">{tr("link-mode-lookup")}</SelectItem>
                    <SelectItem value="1">{tr("link-mode-copied")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {pendingType === "enum_ledger" && (
              <div className="space-y-2">
                <Label htmlFor="enum-ledger-options">{tr("builder-enum-options")}</Label>
                <Input id="enum-ledger-options" value={pendingEnumOptions} onChange={(e) => setPendingEnumOptions(e.target.value)} placeholder={tr("builder-enum-options-placeholder")} />
              </div>
            )}
            {isLinkedValueType(pendingType) && (
              <div className="space-y-2">
                <Label>{tr("builder-from-link-column")}</Label>
                <Select
                  value={pendingFromLink}
                  onValueChange={(value) => {
                    setPendingFromLink(value);
                    setPendingFromSource("");
                  }}
                  disabled={stagedLinkColumns.length === 0}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("builder-from-choose-link")} />
                  </SelectTrigger>
                  <SelectContent>
                    {stagedLinkColumns.map((column) => (
                      <SelectItem key={column.name} value={column.name}>
                        {column.name}
                        {" → "}
                        {column.target}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {isLinkedValueType(pendingType) && (
              <div className="space-y-2">
                <Label>{tr("builder-from-source-column")}</Label>
                <Select
                  value={pendingFromSource}
                  onValueChange={setPendingFromSource}
                  disabled={!pendingFromLink || pendingFromSourceColumns.length === 0}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("builder-from-choose-source")} />
                  </SelectTrigger>
                  <SelectContent>
                    {pendingFromSourceColumns.map((column) => (
                      <SelectItem key={column.name} value={column.name}>
                        {column.name}
                        {" · "}
                        {column.fieldType}
                        {column.currency ? ` · ${column.currency}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Label>{tr("link-mode")}</Label>
                <Select value={String(pendingFromMode)} onValueChange={(value) => { const mode = linkModeFromSelect(value); setPendingFromMode(mode); if (mode !== LinkMode.Copied) setPendingFromOverridable(false); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">{tr("linked-value-mode-lookup")}</SelectItem>
                    <SelectItem value="1">{tr("linked-value-mode-copied")}</SelectItem>
                  </SelectContent>
                </Select>
                {pendingFromMode === LinkMode.Copied && (
                  <Label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={pendingFromOverridable} onCheckedChange={(checked) => setPendingFromOverridable(!!checked)} />
                    <span>{tr("linked-value-overridable")}</span>
                  </Label>
                )}
              </div>
            )}
            {(pendingMeta.requires_currency || pendingMeta.requiresCurrency) && (
              <div className="space-y-2">
                <Label>{tr("td-currency")}</Label>
                <Select value={pendingPerRow ? PER_ROW_CURRENCY : pendingCurrency || "inherit"} onValueChange={(value) => { setPendingPerRow(value === PER_ROW_CURRENCY ? emptyPerRowCurrency : null); setPendingCurrency(value === "inherit" || value === PER_ROW_CURRENCY ? "" : value); }}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tr("td-currency")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="inherit">{tr("builder-inherit-table-currency")}</SelectItem>
                    <SelectItem value={PER_ROW_CURRENCY}>{tr("builder-currency-per-row")}</SelectItem>
                    {currencyCodes.map((currency) => (
                      <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {(pendingType === "money" || pendingType === "exchange_rate") && <MoneyConversionFields standalone={pendingType === "exchange_rate"} sources={currencyColumns(columns)} value={pendingConversion} onChange={setPendingConversion}
              groups={groups} ownerGroups={ownerGroups}
              currency={conversionCurrency} dates={requiredDates} enabled={ratesEnabled && !global} />}
            {pendingPerRow && (pendingMeta.requires_currency || pendingMeta.requiresCurrency) && (
              <PerRowCurrencyFields value={pendingPerRow} onChange={setPendingPerRow} links={stagedLinkColumns}
                sourceColumnsOf={(target) => currencySourceTables.find((sourceTable) => sourceTable.name === target)?.columns ?? []} />
            )}
          </div>
          {isLinkedValueType(pendingType) && (
            <div className="rounded-lg border border-ring bg-primary-surface text-primary-surface-foreground px-4 py-3">
              <p className="flex items-center gap-1.5 text-sm font-medium">{tr("builder-from-summary")}<Hint id="builder-from-hint" /></p>
              {pendingProjectionSummary && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {pendingProjectionSummary}
              </p>}
            </div>
          )}
          <div className="flex flex-wrap gap-4 border-t pt-4 sm:items-end">
            <div className="flex flex-1 flex-wrap gap-x-5 gap-y-2">
              {pendingType === "exchange_rate" ? null : pendingAutomaticallyIndexed
                ? (
                <div className="flex min-h-8 items-center">
                  <Badge variant="secondary" className="font-normal text-muted-foreground">
                    {tr("td-indexed-automatically-tag")}
                  </Badge>
                </div>
              )
                : (
                <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
                  <Checkbox
                    checked={pendingIndexed || pendingIsUnique}
                    disabled={pendingMeta.compound || pendingIsUnique || isLinkedValueType(pendingType)}
                    onCheckedChange={(v) => setPendingIndexed(!!v)}
                  />
                  {tr("td-col-indexed")}
                </Label>
              )}
              {isLinkedValueType(pendingType) && (
                <div className="flex min-h-8 items-center">
                  <Badge variant="secondary" className="font-normal">{tr("column-flag-read-only")}</Badge>
                </div>
              )}
              <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
                <Checkbox
                  checked={pendingRequired}
                  disabled={!!pendingMeta.compound || pendingType === "exchange_rate"}
                  onCheckedChange={(v) => setPendingRequired(!!v)}
                />
                {tr("td-required")}
              </Label>
              {pendingCanBeUnique && (
                <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
                  <Checkbox
                    checked={pendingUnique}
                    onCheckedChange={(v) => setPendingUnique(!!v)}
                  />
                  {tr("td-unique")}
                </Label>
              )}
              {pendingType !== "exchange_rate" && !isLinkedValueType(pendingType) && <LedgerRoleField disabled={pendingPush}
                allowNegative={allowNegative} onAllowNegativeChange={setAllowNegative}
                keeps={pendingQuantityLedger} onKeepsChange={setPendingQuantityLedger} booleanLedger={pendingBooleanLedger} onBooleanLedgerChange={setPendingBooleanLedger}
                canKeepBoolean={!global && !!(pendingMeta.allows_boolean_ledger ?? pendingMeta.allowsBooleanLedger)}
                canKeep={!global && (pendingMeta.allows_quantity_ledger ?? pendingMeta.allowsQuantityLedger ?? true) !== false} />}
              {!global && POSTABLE_TYPES.has(pendingType) && <LedgerPushToggle checked={pendingPush} onChange={setPendingPush}
                options={pendingPushOptions} sourceType={pendingType} disabled={pendingQuantityLedger || !!pendingBooleanLedger}
                dates={requiredDates} />}
              {(pendingMeta.requires_currency || pendingMeta.requiresCurrency) && (
                <Label className="flex min-h-8 cursor-pointer items-center gap-3 text-sm">
                  <Checkbox checked={pendingRounded} onCheckedChange={(v) => setPendingRounded(!!v)} />
                  {tr("gui-half-up-rounding")}
                </Label>
              )}
            </div>
            <Button
              disabled={!canStageColumn}
              onClick={stageColumn}
              className="w-full shrink-0 sm:w-auto"
            >
              {tr("gui-add-to-draft")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <CardTitle className="text-base">{tr("msg-columns-2")}{columns.length})</CardTitle>
            {columns.length > 0 && <Hint id="builder-columns-order-hint" />}
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {columns.length === 0 ? (
            <p className={uiText.help}>{tr("gui-add-at-least-one-column")}</p>
          ) : columns.map((col, idx) => {
            const automaticallyIndexed = isAutomaticallyIndexedFieldType(col.field_type) || col.unique;
            const indexable = !col.compound && !automaticallyIndexed && !col.linked_value && !col.exchange_rate;
            const generatedColumns = generatedColumnsFor(col);
            return (
              <div key={idx} className="overflow-hidden rounded-md border bg-muted">
                <div className="flex flex-wrap items-start gap-2 p-2 sm:items-center">
                  <span className="min-w-0 w-full break-words text-sm font-semibold sm:w-[200px]">
                    {col.name}
                  </span>
                  <span className="min-w-0 w-full break-words text-sm text-muted-foreground sm:w-[200px]">
                    {col.exchange_rate ? tr("builder-rate-selection") : col.linked_value ? `${tr("builder-from-type")}: ${col.linked_value.link_column} → ${col.linked_value.source_column} · ${tr(linkedValueModeLabelKey(col.linked_value.mode))}${col.linked_value.overridable ? ` · ${tr("column-flag-overridable")}` : ""}` : `${col.field_type}${col.field_type.startsWith("link(") ? ` · ${tr(linkModeLabelKey(col.link_mode))}` : ""}`}
                  </span>
                  <div className="flex w-full items-center sm:w-[170px]">
                    {indexable ? (
                      <Label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox checked={!!col.indexed} onCheckedChange={() => toggleColumnIndex(idx)} />
                        {tr("builder-th-indexed")}
                      </Label>
                    ) : automaticallyIndexed ? (
                      <Badge variant="secondary" className="font-normal text-muted-foreground">
                        {tr("td-indexed-automatically-tag")}
                      </Badge>
                    ) : (
                      <span className={uiText.help}>—</span>
                    )}
                  </div>
                  <div className="flex min-w-0 w-full flex-1 flex-wrap gap-2">
                    {col.name === ownerLink && <Badge variant="outline">{tr("table-owner-link")}</Badge>}
                    {col.required && (
                      <Badge variant="outline">{tr("column-flag-required")}</Badge>
                    )}
                    {col.unique && (
                      <Badge variant="outline">{tr("column-flag-unique")}</Badge>
                    )}
                    {col.quantity_ledger && (
                      <Label className="flex items-center gap-2 text-sm">
                        <Badge variant="outline">{tr("column-flag-quantity-ledger")}</Badge>
                        <Checkbox checked={!!col.allow_negative_balance} disabled={busy}
                          onCheckedChange={(v) => setColumns((prev) => prev.map((entry, pos) =>
                            pos === idx ? { ...entry, allow_negative_balance: v === true } : entry))} />
                        {tr("ledger-allow-negative")}
                      </Label>
                    )}
                    {col.boolean_ledger === 1 && <Badge variant="outline">{tr("builder-ledger-keep-any")}</Badge>}
                    {col.boolean_ledger === 2 && <Badge variant="outline">{tr("builder-ledger-keep-all")}</Badge>}
                    {col.conversion && <Badge variant="outline">{tr("builder-conversion-generated", { name: col.conversion.column || `${col.name} in ${groups.find(r => r.name === col.conversion?.rate_column)?.definition.target_currency ?? ""}` })}</Badge>}
                    {col.conversion && <Badge variant="outline">{tr("builder-rate-badge", { name: col.conversion.rate_column })}</Badge>}
                    {col.exchange_rate && <Badge variant="outline">{col.exchange_rate.source_currency || col.exchange_rate.source_currency_column} → {col.exchange_rate.target_currency} · {col.exchange_rate.date_column || tr("builder-rate-owner", { name: col.exchange_rate.owner_rate_column })}</Badge>}
                    {(col.pushes || !!col.ledger_postings?.length) && <LedgerPushTargets column={col} links={stagedLinkColumns} targetTables={ledgerTargetTables}
                      onAddLink={addLinkColumn} dates={requiredDates} disabled={busy}
                      onChange={(postings) => setColumns((prev) => prev.map((entry, position) => position === idx ? { ...entry, ledger_postings: postings } : entry))} />}
                    {col.conversion && <ConvertedLedgerTargets conversion={col.conversion} name={col.name} rates={groups}
                      links={stagedLinkColumns} targetTables={ledgerTargetTables} onAddLink={addLinkColumn} disabled={busy}
                      onChange={conversion => setColumns(prev => prev.map((entry, position) => position === idx ? { ...entry, conversion } : entry))} />}
                    {col.row_currency && <Badge variant="outline">{tr("column-flag-currency-per-row")}</Badge>}
                    {col.currency && (
                      <Badge variant="outline">
                        {col.currency}
                        {", "}
                        {col.rounded ? tr("td-money-half-up") : tr("td-money-exact")}
                      </Badge>
                    )}
                    {projectionLinkFromColumn(col) && (
                      <Badge variant="secondary">{tr("column-flag-read-only")}</Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1 max-sm:ml-auto">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      className="max-sm:size-8"
                      disabled={idx === 0}
                      aria-label={tr("builder-move-up", { name: col.name })}
                      onClick={() => setColumns((p) => {
                        const a = [...p];
                        [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]];
                        return a;
                      })}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      className="max-sm:size-8"
                      disabled={idx === columns.length - 1}
                      aria-label={tr("builder-move-down", { name: col.name })}
                      onClick={() => setColumns((p) => {
                        const a = [...p];
                        [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]];
                        return a;
                      })}
                    >
                      <ArrowDown />
                    </Button>
                    <Button size="xs" variant="ghost" className="max-sm:h-8" onClick={() => removeColumn(idx)}>
                      {tr("common-remove")}
                    </Button>
                  </div>
                </div>
                {generatedColumns.map((generated) => (
                  <div
                    key={generated.source_name ?? generated.name}
                    className="flex flex-wrap gap-1.5 border-t bg-muted px-3 py-2 text-sm sm:items-center sm:pl-8"
                  >
                    <span className="min-w-0 w-full break-words font-mono sm:w-[190px]">
                      {"↳ "}
                      {generated.source_name ?? generated.name}
                      {generated.source_name !== generated.name && (
                        <Badge variant="outline" className="ml-2 font-sans font-normal">
                          {tr("builder-renamed-to", { alias: generated.name })}
                        </Badge>
                      )}
                    </span>
                    <span className="min-w-0 w-full break-words text-muted-foreground sm:w-[200px]">
                      {generated.field_type ?? generated.fieldType}
                    </span>
                    <span className="sm:w-[170px]">
                      {isAutomaticallyIndexedFieldType(generated.field_type ?? generated.fieldType) ? (
                        <Badge variant="secondary">{tr("td-indexed-automatically-tag")}</Badge>
                      ) : (
                        <Label className="flex cursor-pointer items-center gap-2">
                          <Checkbox checked={generatedIndexes.includes(generated.name)} onCheckedChange={(value) => setGeneratedIndexes((current) => value ? [...current, generated.name] : current.filter((name) => name !== generated.name))} />
                          {tr("builder-th-indexed")}
                        </Label>
                      )}
                    </span>
                    <div className="flex flex-1 flex-wrap gap-2">
                      <Badge variant="secondary">
                        {tr("column-flag-generated-from", { source: col.field_type })}
                      </Badge>
                      {(generated.inherits_currency ?? generated.inheritsCurrency) && col.currency && (
                        <Badge variant="outline">
                          {col.currency}
                          {", "}
                          {col.rounded ? tr("td-money-half-up") : tr("td-money-exact")}
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
                {String(col.field_type).toLowerCase() === "accounting" && (
                  <div className="flex flex-wrap gap-1.5 border-t bg-muted px-3 py-2 text-sm sm:items-center sm:pl-8">
                    <span className="min-w-0 w-full break-words font-mono sm:w-[190px]">
                      ↳ account_id
                      {generatedAliases.account?.trim() && (
                        <Badge variant="outline" className="ml-2 font-sans font-normal">
                          {tr("builder-renamed-to", { alias: generatedAliases.account.trim() })}
                        </Badge>
                      )}
                    </span>
                    <span className="min-w-0 w-full text-muted-foreground sm:w-[200px]">BIGINT</span>
                    <span className="sm:w-[170px]">
                      <Badge variant="secondary">{tr("td-indexed-automatically-tag")}</Badge>
                    </span>
                    <Badge variant="outline">{tr("column-flag-system")}</Badge>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {generatedAliasRows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5 text-base">{tr("builder-rename-generated")}<Hint id="builder-rename-generated-hint2" /></CardTitle>
          </CardHeader>
          <CardContent className="layout-cards grid gap-3">
            {generatedAliasRows.map(({ source, fieldType }) => (
              <div key={source} className="space-y-1.5">
                <Label
                  htmlFor={`builder-generated-alias-${source}`}
                  className="flex items-baseline justify-between gap-2"
                >
                  <code className="font-mono text-xs">{source}</code>
                  <span className="text-xs font-normal text-muted-foreground">{fieldType}</span>
                </Label>
                <Input
                  id={`builder-generated-alias-${source}`}
                  value={generatedAliases[source] ?? ""}
                  onChange={(event) => setGeneratedAlias(source, event.target.value)}
                  aria-label={tr("builder-rename-aria", { name: source })}
                  placeholder={source}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {(ownerChoices.length > 0 || ownerLink !== null) && (
        <Card>
          <CardContent className="pt-6">
            <OwnerLinkField links={ownerChoices} value={ownerLink} onChange={setOwnerLink} disabled={busy} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{tr("builder-row-display")}</CardTitle>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {tr("builder-row-display-hint").replace(/<\/?code>/g, "")}
          </p>
        </CardHeader>
        <CardContent>
          <div className="layout-cards grid gap-3">
            <Label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <Checkbox
                checked={rowDisplayColumns.length === 0}
                onCheckedChange={() => toggleRowDisplay("id")}
              />
              <code className="font-mono font-semibold">id</code>
            </Label>
            {rowDisplayCandidates.map((name) => {
              const position = rowDisplayColumns.indexOf(name);
              return (
                <Label
                  key={name}
                  className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
                >
                  <Checkbox checked={position !== -1} onCheckedChange={() => toggleRowDisplay(name)} />
                  <code className="min-w-0 flex-1 truncate font-mono font-semibold" title={name}>{name}</code>
                  {position !== -1 && (
                    <Badge variant="secondary" className="tabular-nums">{position + 1}</Badge>
                  )}
                </Label>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button size="lg" disabled={busy || !!blueprintError} onClick={create} className="w-full px-8 sm:w-auto sm:min-w-44">
          {busy ? tr("msg-creating") : tr("msg-create-table")}
        </Button>
      </div>
      <MessageDialog
        open={createdTable !== null}
        onOpenChange={(open) => {
          if (!open) setCreatedTable(null);
        }}
        title={(
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-success-text" />
            {tr("builder-table-created-title")}
          </span>
        )}
        description={createdTable ? tr("builder-table-created-message", { table: createdTable }) : ""}
        footer={blueprintSource ? <Button onClick={returnToBlueprint}>{tr("blueprint-return")}</Button> : undefined}
      />
    </PageLayout>
  );
}
