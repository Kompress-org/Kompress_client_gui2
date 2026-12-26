import { readRowRevision } from "@/records/lib/rowRevision";
import { translate as tr } from "@/i18n";
import { savedChildCount, savedChildGroups } from "@/records/history/historyPreview";
import { journalIdFromRecordResponse, type RecordLedgerIdentity } from "@/modules/accounting/lib/journalPreview";
import { initializeValueOverrides, isExchangeRateField } from "@/records/lib/computedScripts";
import type { StaleSaveReview } from "@/records/lib/conflict";
import { applyHydratedLinkResponse, hydrateSavedLinks, recordLookupsSuspended, recordResolvedLinks } from "@/records/lib/linkVersions";
import { layOutMoneyFields } from "@/records/lib/moneyLayout";
import { exactRecordNavigation, navigationBoundsFromResponse, normalizeRecordId } from "@/records/lib/openExactRecord";
import { buildRecordFieldDefinitions } from "@/records/lib/recordFields";
import type { PrefetchedTableOpen, RecordMetadata } from "@/records/lib/recordPrefetch";
import { createEmptyFormState, pendingLinkHydrations, recomputeUnsavedChanges, syncBaseline, type FormStateShape } from "@/records/lib/state";
import { buildFormValidationSet } from "@/records/lib/validation";
import { conflictClassificationKey, rowCurrencySources, type NavigationMode } from "@/records/lib/recordEditorHelpers";

export function conflictClassificationLabel(classification: StaleSaveReview["fields"][number]["classification"]): string {
  return tr(conflictClassificationKey(classification));
}

export function navigationBounds(response: any, fallback: { current: number; total: number }) {
  return navigationBoundsFromResponse(response) ?? fallback;
}

export function applyHydratedLink(next: FormStateShape, { fieldIndex, id }: ReturnType<typeof pendingLinkHydrations>[number], response: any) {
  return applyHydratedLinkResponse(next, fieldIndex, id, response);
}

// Keep counts for the same row and show the waiting mark immediately for a new one.
export function markChildCounts(state: FormStateShape, shown?: FormStateShape) {
  for (const index of state.childReferenceFields) state.values[index] ||= (shown?.id === state.id && shown.values[index]) || "…";
}

export function hydrateLoadedRecord(
  profile: string,
  table: string,
  metadata: RecordMetadata,
  loaded: PrefetchedTableOpen["loaded"],
  navigationMode: NavigationMode,
  exactRecordId: string | undefined,
  requestedVersion: string | undefined,
  linkRecords: PrefetchedTableOpen["linkRecords"] | null,
) {
  const { structure, details, scripts, rawValidations, columnInfo } = metadata;
  const row = loaded.row ?? loaded.data ?? loaded;
  const data: Record<string, string> = row?.data ?? row ?? {};
  const cols: any[] = structure.columns ?? structure.table_structure?.columns ?? [];
  // The link field already shows all its display columns, so they get no rows of their own here.
  const defs = layOutMoneyFields(buildRecordFieldDefinitions(cols, details, table, scripts, columnInfo).filter((def) => !def.dataKey.startsWith("__link_display_")), structure);
  // Build per-field validation map and store for pre-save checks
  const validationSet = buildFormValidationSet(defs, rawValidations);

  const next = createEmptyFormState(profile, table, defs);
  defs.forEach((def, idx) => {
    if (def.childReference) next.childReferenceFields.add(idx);
  });
  // Wire field bookkeeping like UiService::load_table_view — quantity-ledger, child refs, link projections
  try {
    const detailForBookkeeping = (details?.tables ?? []).find((t: any) => t.name === table);
    const behaviors: Record<string, any> = detailForBookkeeping?.column_behaviors ?? detailForBookkeeping?.columnBehaviors ?? {};
    const quantityNames = new Set<string>(
      (detailForBookkeeping?.columns ?? structure.columns ?? [])
        .filter((c: any) => c.quantity_ledger ?? c.quantityLedger)
        .map((c: any) => c.name),
    );
    defs.forEach((def, idx) => {
      if (quantityNames.has(def.dataKey)) next.quantityLedgerFields.add(idx);
      const beh: any = behaviors[def.dataKey];
      if (def.isComputed || (def.linkedValue && !def.linkedValue.overridable) || def.fixedCurrency || (beh?.generated_from?.includes(".") && !isExchangeRateField(def))) next.serverOwnedFields.add(idx);
    });
  } catch {}
  const tableDetail = (details?.tables ?? []).find((t: any) => t.name === table);
  const journalId = journalIdFromRecordResponse(loaded);
  if (tableDetail?.global) {
    next.isGlobal = true;
    next.ownerProfile = tableDetail.profile_name ?? tableDetail.profileName ?? profile;
  }
  next.carry = metadata.carry;

  const ownedChildren = requestedVersion ? savedChildGroups(loaded) : null;
  for (let i = 0; i < defs.length; i++) {
    const dk = defs[i].dataKey;
    const reference = defs[i].childReference;
    if (reference) {
      if (requestedVersion) next.values[i] = savedChildCount(ownedChildren, reference)?.toString() ?? "";
      continue;
    }
    // Computed script targets are hydrated from dependency cache server-side; keep placeholder until server recomputes
    next.values[i] = data[dk] != null ? String(data[dk]) : "";
  }
  const idRaw = data.id ?? row?.id ?? loaded.last_id ?? loaded.lastId ?? exactRecordId ?? "";
  const normalizedId = normalizeRecordId(idRaw);
  const numericId = Number(normalizedId ?? 0);
  const idNum = Number.isSafeInteger(numericId) ? numericId : 0;
  next.id = normalizedId ?? "";
  next.lookupsSuspended = Boolean(requestedVersion) || recordLookupsSuspended(loaded);
  next.rowRevision = readRowRevision(data.row_revision ?? data.rowRevision ?? row?.row_revision);
  const numericLastId = Number(loaded.last_id ?? loaded.lastId ?? idNum ?? 0);
  const lastIdNum = Number.isSafeInteger(numericLastId) ? numericLastId : 0;
  const fallbackTotal = Number.isFinite(lastIdNum) && lastIdNum > 0 ? lastIdNum : 0;
  const fallbackBounds = { current: Math.max(fallbackTotal, 1), total: fallbackTotal };
  const bounds = navigationBounds(loaded, fallbackBounds);
  let exactPositionKnown = !requestedVersion;
  if (exactRecordId && !requestedVersion) {
    const exactBounds = exactRecordNavigation(
      next.id || exactRecordId,
      navigationMode,
      loaded.navigation ?? loaded.row?.navigation,
      bounds.total,
    );
    next.totalCount = exactBounds.total;
    next.currentPosition = exactBounds.current;
    exactPositionKnown = exactBounds.positionKnown;
  } else if (!requestedVersion) {
    next.totalCount = bounds.total;
    next.currentPosition = bounds.current;
  } else {
    next.currentPosition = 0;
  }
  if (next.id && linkRecords) {
    next.resolvedLinks = recordResolvedLinks(loaded);
    next.hydratedLinkData = {};
    initializeValueOverrides(next, scripts, loaded);
    syncBaseline(next);
    hydrateSavedLinks(next);
    for (const link of pendingLinkHydrations(next)) {
      applyHydratedLink(next, link, linkRecords[`${link.tableName}\0${link.id}`]);
    }
    recomputeUnsavedChanges(next);
  }
  if (next.id && !requestedVersion) markChildCounts(next);
  const committedLedger: RecordLedgerIdentity | null = next.id && !requestedVersion
    ? { profile, table, recordId: next.id, rowRevision: next.rowRevision, journalId } : null;
  return {
    form: next, fieldValidations: validationSet.perField, exactPositionKnown, ownedChildren,
    tableHasLedger: metadata.hasLedger || journalId !== null, committedLedger,
    seenCurrencySources: rowCurrencySources(next, metadata.currencySources),
  };
}
