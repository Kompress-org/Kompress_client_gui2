import { translateSystemMessage } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { bankReconciliationApi } from "@/modules/bank_reconciliation/api";
import { accountingApi } from "@/modules/accounting/api";
import { translate as tr, translateError } from "@/i18n";
import { formatTemporal } from "@/shared/temporal/temporal";
import { SourceKind, EntryState, MatchState, MatchPurpose, candidateKey, selectedAllocations,
  type BankBinding, type BankCandidate, type BankTable, type ReviewItem, type ResolutionGroup, type SourceBinding, type BankIssue } from "@/modules/bank_reconciliation/bankReconciliation";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";

export function BankTransactionReview({ profile, item, showMatches, binding, tables, issues, busy, canConfirm, canUndo, canCreate, onResolve, onUndo, onCreate }: {
  profile: string; item: ReviewItem; showMatches?: boolean; binding: BankBinding; tables: BankTable[]; issues: BankIssue[]; busy: boolean; canConfirm: boolean; canUndo: boolean;
  canCreate: (table: string) => boolean; onResolve: (groups: ResolutionGroup[], reason: string) => void;
  onUndo: (id: string, reason: string) => void; onCreate: (source: SourceBinding, amount: string) => void;
}) {
  const initial = Object.fromEntries(item.groups.flatMap((group) => group.proposed_allocations.flatMap((allocation) => allocation.record ? [[candidateKey(allocation.record), allocation.amount.amount]] : [])));
  const [amounts, setAmounts] = useState<Record<string, string>>(initial);
  const [candidates, setCandidates] = useState<Record<number, BankCandidate[]>>(Object.fromEntries(item.groups.map((group) => [group.kind, group.candidates])));
  const [queries, setQueries] = useState<Record<number, string>>({});
  const [noInvoice, setNoInvoice] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const [dirty, setDirty] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const unresolved = item.groups.filter((group) => group.state !== EntryState.Matched);
  const conflict = unresolved.some((group) => group.state === EntryState.Conflict);
  const fee = item.entry.bank_transaction_code.split("/").some((code) => code === "CHRG" || code === "FEES");

  async function search(kind: SourceKind) {
    if (searching || busy) return;
    setSearching(true); setError("");
    try {
      const result = await bankReconciliationApi.bankSuggestMatches(profile, item.entry.id, kind, queries[kind] ?? "");
      if (!alive.current) return;
      setCandidates((previous) => {
        const merged = new Map((previous[kind] ?? []).filter((candidate) => !!amounts[candidateKey(candidate.record)]).map((candidate) => [candidateKey(candidate.record), candidate]));
        for (const candidate of result.candidates) merged.set(candidateKey(candidate.record), candidate);
        return { ...previous, [kind]: [...merged.values()] };
      });
    } catch (error) { if (alive.current) setError(translateError(error)); }
    finally { if (alive.current) setSearching(false); }
  }

  function confirm() {
    try {
      const groups = unresolved.flatMap((group): ResolutionGroup[] => {
        if (group.kind === SourceKind.Invoice && noInvoice) {
          if (!reason.trim()) throw new Error(tr("bank-no-invoice-reason"));
          return [{ kind: group.kind, purpose: MatchPurpose.NoInvoice, allocations: [] }];
        }
        const allocations = selectedAllocations(candidates[group.kind] ?? [], amounts);
        return allocations.length ? [{ kind: group.kind, purpose: group.proposed_purpose, allocations }] : [];
      });
      if (!groups.length) { setError(tr("bank-choose-allocations")); return; }
      setError(""); onResolve(groups, reason);
    } catch (error) { setError(translateError(error)); }
  }

  return <article className="grid gap-4 rounded-xl border bg-card p-5 max-sm:p-3" data-dirty={dirty ? "true" : undefined}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-semibold">{item.entry.counterparty || item.entry.reference || (fee ? tr("bank-fee-title") : tr("bank-transaction"))}</h3>
        <p className="text-sm text-muted-foreground">{formatTemporal(item.entry.booking_date)} · {item.entry.reference || item.entry.bank_reference}</p></div>
      <strong className="text-lg tabular-nums max-sm:break-all">{item.entry.amount.amount} {item.entry.amount.currency}</strong>
    </div>
    {item.entry.description && <p className="text-sm">{item.entry.description}</p>}
    {conflict && <p className="text-sm text-destructive-text">{tr("bank-changed-records")}</p>}
    {issues.map((issue, index) => <p key={index} className="text-sm text-muted-foreground">{translateSystemMessage(issue.message)}</p>)}
    {error && <ErrorAlert>{error}</ErrorAlert>}
    <fieldset disabled={busy || searching} className="grid gap-4">
      {item.groups.map((group) => <div key={group.kind} className="grid gap-2 rounded-lg bg-muted p-3">
        <div className="flex items-center justify-between max-sm:flex-wrap max-sm:gap-x-2"><span className="font-medium">{tr(`bank-kind-${group.kind}`)}</span><span className="text-sm">{tr(item.matches.some((match) => match.kind === group.kind && match.state === MatchState.Confirmed && match.purpose === MatchPurpose.NoInvoice) ? "bank-no-invoice" : `bank-state-${group.state}`)}</span></div>
        {group.state !== EntryState.Matched && group.state !== EntryState.Conflict && <>
          {group.proposed_purpose === MatchPurpose.LinkedInvoice ? <p className="text-sm text-muted-foreground">{tr("bank-linked-invoice-help")}</p> : <>
            <p className="text-sm">{tr(group.certain ? "bank-existing-evidence" : "bank-choose-records")} · {group.remaining_amount.amount} {item.entry.amount.currency}</p>
            <div className="flex gap-2"><Input aria-label={tr("bank-search-match")} placeholder={tr("bank-search-match")} value={queries[group.kind] ?? ""} maxLength={200}
              onChange={(event) => setQueries((queries) => ({ ...queries, [group.kind]: event.target.value }))} />
              <Button variant="outline" onClick={() => void search(group.kind)}>{tr("bank-search")}</Button></div>
          </>}
          {!noInvoice || group.kind !== SourceKind.Invoice ? <>
            {(candidates[group.kind] ?? []).map((candidate) => {
              const key = candidateKey(candidate.record);
              const linked = group.proposed_purpose === MatchPurpose.LinkedInvoice;
              return <div key={key} className="flex flex-wrap items-center gap-3 rounded-md border bg-background p-3">
                {!linked && <input type="checkbox" aria-label={`${tr("bank-select")} ${candidate.reference || candidate.record.row_id}`} checked={!!amounts[key]} onChange={(event) => {
                  setDirty(true);
                  if (!event.target.checked) return setAmounts((amounts) => ({ ...amounts, [key]: "" }));
                  accountingApi.moneyMinimum(item.entry.amount.currency, group.remaining_amount.amount, candidate.remaining_amount.amount)
                    .then((amount) => { if (alive.current) setAmounts((amounts) => ({ ...amounts, [key]: amount })); },
                      (error) => { if (alive.current) setError(translateError(error)); });
                }} />}
                <div className="min-w-40 flex-1 text-sm"><p>{candidate.reference || `${tables.find((table) => table.id === candidate.record.table_id)?.name ?? ""} · ${candidate.record.row_id}`} · {candidate.counterparty}</p>
                  <p className="text-muted-foreground">{formatTemporal(candidate.date)} · {candidate.evidence_codes.map((code) => tr(`bank-evidence-${code}`)).join(" · ")}</p></div>
                {linked ? <span>{amounts[key]} {item.entry.amount.currency}</span> : <label className="grid gap-1 text-xs">{tr("bank-allocation")}<Input className="w-36" inputMode="decimal" value={amounts[key] ?? ""}
                  onChange={(event) => { setAmounts((amounts) => ({ ...amounts, [key]: event.target.value })); setDirty(true); }} /></label>}
              </div>;
            })}
            {!(candidates[group.kind]?.length) && <p className="text-sm text-muted-foreground">{tr(fee && group.kind === SourceKind.Ledger ? "bank-fee-missing" : "bank-no-candidates")}</p>}
          </> : null}
          {group.kind === SourceKind.Invoice && group.proposed_purpose !== MatchPurpose.LinkedInvoice && !item.matches.some((match) => match.kind === SourceKind.Invoice && match.state === MatchState.Confirmed) && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={noInvoice} onChange={(event) => { setNoInvoice(event.target.checked); setDirty(true); }} />{tr("bank-no-invoice")}</label>}
          {group.kind !== SourceKind.Invoice && binding.sources.filter((source) => source.kind === group.kind).map((source) => {
            const table = tables.find((table) => table.id === source.table_id);
            return table && canCreate(table.name) && <Button key={source.table_id} variant="outline" className="justify-self-start" onClick={() => onCreate(source, group.remaining_amount.amount)}>
              {tr(fee && group.kind === SourceKind.Ledger ? "bank-record-fee" : "bank-create-record")} · {table.name}</Button>;
          })}
        </>}
      </div>)}
      <label className="grid gap-1 text-sm">{tr("bank-reason")}<Input value={reason} maxLength={2000} onChange={(event) => { setReason(event.target.value); setDirty(true); }} /></label>
      {unresolved.length > 0 && !conflict && <Button disabled={!canConfirm} className="justify-self-start" onClick={confirm}>{tr("bank-confirm-resolution")}</Button>}
      <details open={showMatches}><summary className="cursor-pointer text-sm">{tr("bank-details")}</summary>
        <p className="my-2 text-xs text-muted-foreground">{item.entry.bank_reference}</p>
        {item.matches.map((match) => <div key={match.id} className="my-2 flex flex-wrap items-center gap-2 text-sm">
          <span>{tr(`bank-kind-${match.kind}`)} · {tr(match.state === MatchState.Confirmed ? "bank-confirmed" : "bank-reversed")} · {formatTemporal(match.created_at)} · {match.reason}</span>
          {match.state === MatchState.Confirmed && <Button variant="outline" disabled={!canUndo || !reason.trim()} onClick={() => onUndo(match.id, reason)}>{tr("bank-undo")}</Button>}
        </div>)}
        <p className="text-xs text-muted-foreground">{tr("bank-undo-reason")}</p>
      </details>
    </fieldset>
  </article>;
}
