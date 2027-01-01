import { useEffect, useRef, useState } from "react";
import { workspaceApi } from "@/workspace/api";
import { tablesApi } from "@/tables/api";
import { recordsApi } from "@/records/api";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import type { Int64 } from "@/shared/utils/int64";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { loadCashRounding, paidColumns, roundingData, roundingSelection, sameRounding, saveCashRounding,
  type CashRoundingApi, type CashRoundingDraft, type CashRoundingSetup } from "@/tables/lib/cashRounding";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Checkbox } from "@/shared/ui/checkbox";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";

const cashRoundingApi: CashRoundingApi = {
  ...workspaceApi,
  ...tablesApi,
  ...recordsApi,
};

function message(cause: unknown): string {
  return cause instanceof Error && cause.message.startsWith("cash-rounding-") ? tr(cause.message) : translateError(cause);
}

export function CashRoundingSettings({ profile, table, revision, disabled = false }: {
  profile: string; table: string; revision: Int64; disabled?: boolean;
}) {
  useTranslation();
  const session = useWorkspaceSession();
  const [setup, setSetup] = useState<CashRoundingSetup | null>(null);
  const [draft, setDraft] = useState<CashRoundingDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const request = useRef(0);
  const saved = setup?.record?.enabled ? setup.record.draft : null;
  const dirty = setup !== null && !sameRounding(saved, draft);
  const review = useDraftAction([session, profile, table, revision, setup, draft, busy, disabled, needsReload]);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  async function load() {
    const generation = ++request.current;
    setBusy(true); setError(""); setSuccess(false);
    try {
      const next = await loadCashRounding(cashRoundingApi, profile, table);
      if (generation !== request.current) return;
      setSetup(next);
      setDraft(next.record?.enabled ? next.record.draft : null);
      setNeedsReload(false);
    } catch (cause) {
      if (generation === request.current) { setError(message(cause)); setNeedsReload(true); }
    } finally {
      if (generation === request.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (!dirtyRef.current) void load();
  }, [profile, table, revision]);
  useEffect(() => () => { request.current += 1; }, []);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    setDraft(saved); setSuccess(false);
  }), [saved]);

  async function save() {
    if (!setup || busy || disabled || needsReload || !dirty) return;
    if (draft) {
      try { roundingData(setup, draft); }
      catch (cause) { setError(message(cause)); return; }
    }
    const generation = ++request.current;
    setBusy(true); setError(""); setSuccess(false);
    let written = false;
    try {
      await saveCashRounding(cashRoundingApi, profile, setup, draft);
      written = true;
      session?.invalidateProfile(profile);
      useWorkspace.getState().bumpSchemaRevision();
      if (generation !== request.current) return;
      const next = await loadCashRounding(cashRoundingApi, profile, table);
      if (generation !== request.current) return;
      setSetup(next);
      setDraft(next.record?.enabled ? next.record.draft : null);
      setSuccess(true);
    } catch (cause) {
      if (generation === request.current) {
        setError(written ? `${tr("cash-rounding-saved-reload")} ${message(cause)}` : message(cause));
        setNeedsReload(true);
      }
    } finally {
      if (generation === request.current) setBusy(false);
    }
  }

  const editable = !busy && !disabled && !needsReload;
  const methods = setup?.table.columns.filter((column) => column.type === "accounting_payment_method") ?? [];
  const choices = setup ? paidColumns(setup.table) : [];
  const dueChoices = setup?.dueOptions.filter((option) => option.columnId !== draft?.paidColumnId) ?? [];
  const missingPaid = draft && !choices.some((column) => column.id === draft.paidColumnId);

  const discard = {
    title: tr("gui-discard-unsaved-changes"),
    description: tr("design-discard-section", { table, section: tr("cash-rounding-title") }),
    confirmLabel: tr("common-discard"),
    destructive: true,
  };

  function selectPaidColumn(id: string | null) {
    if (!setup || !editable || (draft?.paidColumnId ?? null) === id) return;
    const { next, removesSaved, replacesSaved, discardsEdits } = roundingSelection(setup, draft, id);
    const warning = removesSaved || replacesSaved ? {
      title: `${tr("cash-rounding-title")} · ${table}`,
      description: replacesSaved
        ? tr("cash-rounding-replace-rule", { column: choices.find((item) => item.id === id)?.name ?? "" })
        : tr("cash-rounding-remove-rule"),
      children: discardsEdits && <p className="text-sm">{discard.description}</p>,
      confirmLabel: tr(replacesSaved ? "cash-rounding-switch" : "common-remove"),
      destructive: true,
    } : discardsEdits ? discard : null;
    void review(warning, () => {
      setDraft(next);
      setSuccess(false); setError("");
    });
  }

  function change(patch: Partial<CashRoundingDraft>) {
    setDraft((current) => current ? { ...current, ...patch } : null);
    setSuccess(false); setError("");
  }

  return <Card data-dirty={dirty ? "true" : undefined} aria-busy={busy}>
    <CardHeader>
      <CardTitle className="flex items-center gap-1.5">{tr("cash-rounding-title")}<Hint id={["cash-rounding-description", !!setup?.table.accounting && "cash-rounding-posting-hint"]} /></CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      {!setup && busy && <p className="text-sm text-muted-foreground">{tr("gui-loading")}</p>}
      {setup && !setup.table.accounting && <p className="text-sm text-muted-foreground">{tr("cash-rounding-requires-accounting")}</p>}
      {setup?.table.accounting && <>
        {!choices.length && <p className="text-sm text-muted-foreground">{tr("cash-rounding-requires-money")}</p>}
        {choices.map((column) => <div key={column.id} className="space-y-3 rounded-lg border p-3">
          <Label className="flex items-center gap-3">
            <Checkbox checked={draft?.paidColumnId === column.id} disabled={!editable}
              onCheckedChange={(checked) => selectPaidColumn(checked === true ? column.id : null)} />
            <span className="min-w-0 break-words font-semibold">{column.name}</span>
            <span className="font-normal text-muted-foreground">{tr("cash-rounding-apply")}</span>
          </Label>
          {draft?.paidColumnId === column.id && <div className="grid gap-4 pl-7 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor={`rounding-due-${column.id}`}>{tr("cash-rounding-amount-due")}</Label>
              <Select value={draft.dueKey} disabled={!editable} onValueChange={(dueKey) => change({ dueKey })}>
                <SelectTrigger id={`rounding-due-${column.id}`} className="w-full"><SelectValue placeholder={tr("cash-rounding-choose-column")} /></SelectTrigger>
                <SelectContent>{dueChoices.map((option) => <SelectItem key={option.key} value={option.key}>{option.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`rounding-method-${column.id}`}>{tr("cash-rounding-payment-method")}</Label>
              <Select value={draft.methodColumnId} disabled={!editable || !methods.length} onValueChange={(methodColumnId) => change({ methodColumnId })}>
                <SelectTrigger id={`rounding-method-${column.id}`} className="w-full"><SelectValue placeholder={tr("cash-rounding-choose-column")} /></SelectTrigger>
                <SelectContent>{methods.map((method) => <SelectItem key={method.id} value={method.id}>{method.name}</SelectItem>)}</SelectContent>
              </Select>
              {!methods.length && <p className="text-xs text-muted-foreground">{tr("cash-rounding-requires-method")}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor={`rounding-increment-${column.id}`}>{tr("cash-rounding-increment")}</Label>
              <Input id={`rounding-increment-${column.id}`} inputMode="decimal" value={draft.increment} placeholder="0.05"
                disabled={!editable} onChange={(event) => change({ increment: event.target.value })} />
            </div>
          </div>}
        </div>)}
        {missingPaid && <div className="flex items-center gap-3">
          <p className="text-sm">{tr("cash-rounding-missing-column")}</p>
          <Button variant="outline" disabled={!editable} onClick={() => selectPaidColumn(null)}>{tr("common-remove")}</Button>
        </div>}
        <p className="flex items-center gap-1.5 text-sm font-medium">{tr("bank-setup")}<Hint id="cash-rounding-accounts-hint" /></p>
        {!setup.accountsReady && <p className="text-sm text-muted-foreground">{tr("cash-rounding-accounts-required")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={!editable || !dirty} onClick={() => void review(null, save)}>{tr(busy ? "common-saving" : "cash-rounding-save")}</Button>
          <Button variant="outline" disabled={busy || !dirty} onClick={() => void review(discard, () => {
            setDraft(saved); setError(""); setSuccess(false);
          })}>{tr("common-discard")}</Button>
        </div>
      </>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {needsReload && setup && <p className="text-sm">{tr("cash-rounding-reload-before-save")}</p>}
      {success && <FeedbackAlert tone="success">{tr("cash-rounding-saved")}</FeedbackAlert>}
      <RefreshButton disabled={busy || disabled} onRefresh={() => review(
        dirty ? { ...discard, confirmLabel: tr("cash-rounding-reload") } : null, load,
      )} />
    </CardContent>
  </Card>;
}
