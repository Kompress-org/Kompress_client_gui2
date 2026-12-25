import { useEffect, useRef, useState } from "react";
import { pricingApi } from "@/modules/pricing/api";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { translateError } from "@/i18n";
import { PricingChoiceKind, PricingOutcome, type PricePreview, type PricingBinding, type PricingDecision, type PricingSetup } from "@/modules/pricing/lib/pricing";
import { priceColumn, pricingChoicesForSave, pricingInputKey, pricingInputs, validSelectedPrice, type PricingRow, type PricingDraft, type SelectedPrice } from "@/modules/pricing/lib/pricingState";

const EMPTY_BINDINGS: PricingBinding[] = [];
const EMPTY_PREVIEWS: PricePreview[] = [];
const EMPTY_HISTORY: PricingDecision[] = [];
const EMPTY_SELECTED: Record<string, SelectedPrice> = {};
const EMPTY_REASONS: Record<string, string> = {};

export function useRecordPricing({ profile, table, recordId, revision, row, baseline, editing, enabled, onAmount, initialDraft }: {
  profile: string; table: string; recordId: string; revision: string | null; row: PricingRow; baseline: PricingRow;
  editing: boolean; enabled: boolean; onAmount: (column: string, amount: string) => void;
  initialDraft?: PricingDraft;
}) {
  const serverId = useAuth((state) => state.serverId);
  const userId = useAuth((state) => state.userId);
  const endpoint = useConnection((state) => state.endpoint);
  const status = useConnection((state) => state.status);
  const scope = enabled ? JSON.stringify([serverId, userId, endpoint, status, profile, table, enabled]) : "";
  const recordKey = enabled ? JSON.stringify([scope, recordId, revision]) : "";
  const [setupState, setSetup] = useState<{ scope: string; value: PricingSetup | null; error: string }>({ scope: "", value: null, error: "" });
  const [refresh, setRefresh] = useState(0);
  const [previewState, setPreview] = useState<{ key: string; prices: PricePreview[]; error: string }>({ key: "", prices: EMPTY_PREVIEWS, error: "" });
  const [history, setHistory] = useState<{ key: string; decisions: PricingDecision[]; more: boolean; error: string }>({ key: "", decisions: EMPTY_HISTORY, more: false, error: "" });
  const [historyBusy, setHistoryBusy] = useState(false);
  const historySequence = useRef(0);
  const [draft, setDraft] = useState<{ key: string; selected: Record<string, SelectedPrice>; reasons: Record<string, string> }>(() => ({ key: recordKey,
    selected: initialDraft?.selected ?? EMPTY_SELECTED, reasons: initialDraft?.reasons ?? EMPTY_REASONS }));
  const setup = enabled && setupState.scope === scope ? setupState.value : null;
  const bindings = setup?.bindings ?? EMPTY_BINDINGS;
  const previewActive = enabled && editing && bindings.length > 0;
  const inputs = previewActive ? (Object.assign({}, ...bindings.map((binding) => pricingInputs(binding, row))) as PricingRow) : row;
  const previewKey = previewActive ? JSON.stringify([recordKey, bindings.map((binding) => pricingInputKey(binding, row)), editing, refresh]) : "";
  const current = useRef({ scope, recordKey, previewKey });
  current.current = { scope, recordKey, previewKey };
  const selected = enabled && draft.key === recordKey ? draft.selected : EMPTY_SELECTED;
  const reasons = enabled && draft.key === recordKey ? draft.reasons : EMPTY_REASONS;
  const previews = previewActive && previewState.key === previewKey ? previewState.prices : EMPTY_PREVIEWS;
  const previewError = previewActive && previewState.key === previewKey ? previewState.error : "";
  const setupLoading = enabled && setupState.scope !== scope;
  const previewLoading = previewActive && previewState.key !== previewKey;

  useEffect(() => {
    if (!enabled || !profile || !table) return;
    let cancelled = false;
    void pricingApi.getPricingSetup(profile, table).then((value) => {
      if (!cancelled) setSetup({ scope, value, error: "" });
    }).catch((error) => {
      if (!cancelled) setSetup({ scope, value: null, error: translateError(error) });
    });
    return () => { cancelled = true; };
  }, [scope, refresh]);

  useEffect(() => {
    if (!enabled || !editing || !bindings.length) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void pricingApi.previewPricing(profile, table, inputs, recordId || null, recordId ? revision : null).then((prices) => {
        if (!cancelled && current.current.previewKey === previewKey) setPreview({ key: previewKey, prices, error: "" });
      }).catch((error) => {
        if (!cancelled && current.current.previewKey === previewKey) setPreview({ key: previewKey, prices: [], error: translateError(error) });
      });
    }, 200);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [previewKey, enabled, bindings.length]);

  useEffect(() => {
    const request = ++historySequence.current;
    if (!enabled || !recordId || !setup?.enabled) return;
    let cancelled = false;
    setHistoryBusy(true);
    void pricingApi.getPricingHistory(profile, table, recordId, null, revision).then((result) => {
      if (!cancelled && request === historySequence.current) setHistory({ key: recordKey, decisions: result.decisions, more: result.has_more, error: "" });
    }).catch((error) => {
      if (!cancelled) setHistory({ key: recordKey, decisions: [], more: false, error: translateError(error) });
    }).finally(() => { if (!cancelled) setHistoryBusy(false); });
    return () => { cancelled = true; };
  }, [recordKey, setup?.enabled, refresh]);

  async function loadMoreHistory() {
    if (historyBusy || history.key !== recordKey || !history.more || !history.decisions.length) return;
    setHistoryBusy(true);
    const request = historySequence.current;
    try {
      const result = await pricingApi.getPricingHistory(profile, table, recordId, history.decisions[history.decisions.length - 1].id, revision);
      if (current.current.recordKey === recordKey && request === historySequence.current) setHistory((before) => ({ key: recordKey,
        decisions: [...before.decisions, ...result.decisions], more: result.has_more, error: "" }));
    } catch (error) {
      if (current.current.recordKey === recordKey && request === historySequence.current) setHistory((before) => ({ ...before, error: translateError(error) }));
    } finally { if (current.current.recordKey === recordKey && request === historySequence.current) setHistoryBusy(false); }
  }

  function choose(binding: PricingBinding, kind: PricingChoiceKind) {
    const preview = previews.find((preview) => preview.binding_id === binding.id);
    if (!editing || previewLoading || !preview || preview.outcome === PricingOutcome.Incomplete) return;
    const field = priceColumn(binding);
    const amount = kind === PricingChoiceKind.Suggestion ? preview.suggested_price?.amount
      : kind === PricingChoiceKind.Keep ? String(baseline[field] ?? "") : String(row[field] ?? "");
    if (amount === undefined || amount === "") return;
    const selection: SelectedPrice = { inputKey: pricingInputKey(binding, row), amount,
      choice: { binding_id: binding.id, kind, fingerprint: preview.fingerprint, reason: reasons[binding.id] ?? "", conversion_options: null } };
    onAmount(field, amount);
    setDraft((before) => ({ key: recordKey, reasons: before.key === recordKey ? before.reasons : {},
      selected: { ...(before.key === recordKey ? before.selected : {}), [binding.id]: selection } }));
  }

  return {
    bindings, enabled: !!setup?.enabled, setupLoading, previewLoading, previews,
    setupError: enabled && setupState.scope === scope ? setupState.error : "", previewError,
    history: enabled && history.key === recordKey ? history.decisions : EMPTY_HISTORY, historyError: enabled && history.key === recordKey ? history.error : "",
    historyMore: enabled && history.key === recordKey && history.more, historyBusy, loadMoreHistory,
    selected, reasons, choose, refresh: () => setRefresh((value) => value + 1),
    draft: { selected, reasons } as PricingDraft,
    reset: () => setDraft({ key: recordKey, selected: {}, reasons: {} }),
    dirty: editing && Object.keys(selected).length > 0,
    selectedKind: (binding: PricingBinding) => validSelectedPrice(binding, row, selected[binding.id]) ? selected[binding.id].choice.kind : null,
    setReason: (bindingId: string, reason: string) => setDraft((before) => ({ key: recordKey,
      selected: before.key === recordKey ? before.selected : {}, reasons: { ...(before.key === recordKey ? before.reasons : {}), [bindingId]: reason } })),
    choicesForSave: () => {
      if (setupLoading) throw new Error("pricing-wait-for-preview");
      if (setupState.scope === scope && setupState.error) throw new Error(setupState.error);
      const unchanged = bindings.every((binding) => !selected[binding.id] && recordId
        && pricingInputKey(binding, row) === pricingInputKey(binding, baseline)
        && String(row[priceColumn(binding)] ?? "") === String(baseline[priceColumn(binding)] ?? ""));
      if (!unchanged && previewLoading) throw new Error("pricing-wait-for-preview");
      if (!unchanged && previewError) throw new Error(previewError);
      return setup?.enabled && bindings.length ? pricingChoicesForSave(bindings, row, baseline, !!recordId, selected, reasons, previews) : null;
    },
  };
}

export type RecordPricingState = ReturnType<typeof useRecordPricing>;
