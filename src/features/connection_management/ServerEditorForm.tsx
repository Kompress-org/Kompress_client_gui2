import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { useConnection } from "@/stores/app";
import { translateError } from "@/i18n";
import { connectionsApi as api, type Connection } from "./api";
import { deriveServerName, normalizeServerAddress, summarizeConnectionError } from "./errors";

export type ServerEditorFormProps = {
  initial?: Connection | null;
  authenticatedActive?: boolean;
  submitLabel?: string;
  onCancel?: () => void;
  onSaved: (saved: Connection, result: { online: boolean }) => void | Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
};

/** Summarized connection error with the raw text behind a collapsible "Technical details". */
export function ConnectionErrorSummary({ raw }: { raw: string }) {
  useUiLanguage();
  const summary = summarizeConnectionError(raw);
  // Unclassified failures (corrupt history, busy import, …) are clearer verbatim than as "Could not reach server".
  if (summary.kind === "generic") return <ErrorAlert>{raw}</ErrorAlert>;
  const title = uiMessage(summary.titleKey);
  const hint = uiMessage(summary.hintKey);
  const detail = summary.detail || raw;
  return <ErrorAlert>
    <span className="block font-medium">{title}</span>
    {hint && <span className="mt-1 block">{hint}</span>}
    {detail && detail !== title && detail !== hint && <details className="mt-2 break-all text-xs">
      <summary className="cursor-pointer font-medium">{uiMessage("blueprint-detail-technical")}</summary>
      <span className="mt-1 block font-mono">{detail}</span>
    </details>}
  </ErrorAlert>;
}

type FailedAttempt = { value: Connection; raw: string };

export function ServerEditorForm({ initial = null, authenticatedActive = false, submitLabel, onCancel, onSaved, onDirtyChange }: ServerEditorFormProps) {
  useUiLanguage();
  const connectionBusy = useConnection((s) => s.busy);
  const [endpoint, setEndpoint] = useState(initial?.endpoint ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const [failure, setFailure] = useState<FailedAttempt | null>(null);
  const draftId = useRef(initial?.id ?? crypto.randomUUID());
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const dirtyListener = useRef(onDirtyChange);
  dirtyListener.current = onDirtyChange;
  const dirty = endpoint !== (initial?.endpoint ?? "") || name !== (initial?.name ?? "");
  const disabled = busy || connectionBusy;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; dirtyListener.current?.(false); };
  }, []);
  useEffect(() => { dirtyListener.current?.(dirty); }, [dirty]);

  function build(): Connection {
    // The active server's address is locked while signed in, so keep it byte-for-byte.
    const address = authenticatedActive && initial ? initial.endpoint : normalizeServerAddress(endpoint);
    return {
      id: draftId.current,
      name: name.trim() || deriveServerName(address),
      endpoint: address,
      server_id: initial?.server_id ?? null,
      last_connected_at: initial?.last_connected_at ?? null,
      remembered_username: initial?.remembered_username ?? null,
      managed: false,
    };
  }

  async function guarded(work: () => Promise<void>) {
    if (inFlight.current || useConnection.getState().busy) return;
    inFlight.current = true;
    setBusy(true); setError("");
    try { await work(); } catch (err) { if (mounted.current) setError(translateError(err)); }
    finally {
      inFlight.current = false;
      if (mounted.current) { setBusy(false); setTesting(false); }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!endpoint.trim()) return;
    void guarded(async () => {
      setFailure(null);
      const value = build();
      await api.save(value);
      if (!authenticatedActive) {
        setTesting(true);
        try { await api.test(value.id); }
        catch (err) {
          const raw = translateError(err);
          // A typo must not leave an unreachable entry behind: restore the previous state.
          try { if (initial) await api.save(initial); else await api.remove(value.id); } catch { /* keep the connection error visible */ }
          if (mounted.current) setFailure({ value, raw });
          return;
        }
      }
      if (mounted.current) await onSaved(value, { online: true });
    });
  }

  function saveOffline() {
    const attempt = failure;
    if (!attempt) return;
    void guarded(async () => {
      await api.save(attempt.value);
      if (mounted.current) setFailure(null);
      if (mounted.current) await onSaved(attempt.value, { online: false });
    });
  }

  const primaryLabel = authenticatedActive ? uiMessage("reports-save-changes") : submitLabel ?? uiMessage("conn-connect-and-save");

  return <form className="space-y-4" data-dirty={dirty ? "true" : undefined} onSubmit={submit} noValidate>
    {/* Future transport selector (Direct / SSH tunnel) slots in above the address field. */}
    <div className="space-y-2">
      <Label htmlFor="connection-endpoint">{uiMessage("ui-message-8be89710b2f1")}</Label>
      <Input id="connection-endpoint" className="min-h-11" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus required
        value={endpoint} onChange={(event) => { setEndpoint(event.target.value); setFailure(null); }}
        placeholder={uiMessage("conn-server-placeholder")} disabled={disabled || authenticatedActive}
        aria-invalid={failure ? true : undefined} />
      <p className="text-xs text-muted-foreground">{uiMessage("conn-address-auto-https")}</p>
      {authenticatedActive && <p className="text-xs text-muted-foreground">{uiMessage("ui-message-44ab06380f1c")}</p>}
    </div>
    <div className="space-y-2">
      <Label htmlFor="connection-name">{uiMessage("ui-message-e09b37bcc4f3")}</Label>
      <Input id="connection-name" className="min-h-11" maxLength={120} value={name}
        onChange={(event) => { setName(event.target.value); setFailure(null); }}
        placeholder={uiMessage("ui-message-9e380d9991e6")} disabled={disabled} />
    </div>

    {error && <ErrorAlert>{error}</ErrorAlert>}
    {failure && <ConnectionErrorSummary raw={failure.raw} />}

    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>button]:min-h-11 sm:[&>button]:min-h-9">
      {onCancel && <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>{uiMessage("bank-cancel")}</Button>}
      {failure && <Button type="button" variant="outline" disabled={disabled} onClick={saveOffline}>{uiMessage("conn-save-offline")}</Button>}
      <Button type="submit" disabled={disabled || !endpoint.trim()}>
        {testing && <Loader2 className="animate-spin" aria-hidden />}
        {testing ? uiMessage("conn-connecting-action") : primaryLabel}
      </Button>
    </div>
  </form>;
}
