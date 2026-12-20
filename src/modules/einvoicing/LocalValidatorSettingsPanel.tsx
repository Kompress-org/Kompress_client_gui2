import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CircleCheck, FlaskConical, LoaderCircle, TriangleAlert } from "lucide-react";
import { currentGeneration, isCurrentGeneration } from "@/connection_management/context";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";
import { Switch } from "@/shared/ui/switch";
import { confirmUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { einvoicingApi } from "./api";
import {
  LocalValidatorStatus, canSaveSelection, orderedValidators, selectionChanged, testValidators,
  validatorOrder, validatorStatusMessage, validValidatorSettings,
  type LocalValidatorDraft, type LocalValidatorSettings,
} from "./localValidators";

function TestStatus({ status, testing }: { status: LocalValidatorStatus; testing: boolean }) {
  const working = status === LocalValidatorStatus.Passed;
  const untested = status === LocalValidatorStatus.Available;
  const Icon = testing ? LoaderCircle : working ? CircleCheck : untested ? null : TriangleAlert;
  return <div aria-live="polite" className={`flex items-start gap-1.5 text-sm ${testing || untested
    ? "text-muted-foreground" : working ? "text-success-text" : "text-warning-text"}`}>
    {Icon && <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${testing ? "animate-spin" : ""}`} />}
    {testing ? tr("validator-testing") : tr(validatorStatusMessage[status])}
  </div>;
}

function SetupInstructions({ empty }: { empty: boolean }) {
  return <details open={empty} className="rounded-lg border bg-muted/30 p-4 text-sm">
    <summary className="cursor-pointer font-medium">{tr(empty ? "validator-empty" : "validator-install")}</summary>
    <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground">
      <li>{tr("validator-setup")}</li>
      <li>{tr("validator-configure")}
        <code className="mt-1.5 block select-all break-all rounded border bg-background p-2 text-foreground">
          KOMPRESS_PEPPOL_VALIDATORS=/usr/local/bin/kompress-peppol-check
        </code>
      </li>
      <li>{tr("validator-restart")}</li>
    </ol>
  </details>;
}

export function LocalValidatorSettingsPanel() {
  useTranslation();
  const [settings, setSettings] = useState<LocalValidatorSettings>();
  const [edits, setEdits] = useState<LocalValidatorDraft>();
  const [results, setResults] = useState<Map<string, LocalValidatorStatus>>(new Map());
  const [busy, setBusy] = useState<"loading" | "saving" | "testing" | null>("loading");
  const [testing, setTesting] = useState("");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [saved, setSaved] = useState(false);
  const operation = useRef(0);
  const generation = useRef(currentGeneration());
  const draft = edits ?? settings;
  const dirty = !!edits && !!settings && selectionChanged(settings, edits);
  const canSave = !!settings && !!draft && canSaveSelection(settings, draft);

  const run = useCallback(async (action: "loading" | "saving" | "testing", work: (current: () => boolean) => Promise<void>) => {
    const id = ++operation.current;
    const current = () => operation.current === id && isCurrentGeneration(generation.current);
    if (!current()) return;
    setBusy(action);
    setError("");
    setSaved(false);
    try {
      await work(current);
    } catch (cause) {
      if (!current()) return;
      if (grpcErrorCode(cause) === ConnectionErrorCode.Aborted) setStale(true);
      else setError(translateError(cause));
    } finally {
      if (current()) {
        setBusy(null);
        setTesting("");
      }
    }
  }, []);

  const load = useCallback(() => run("loading", async current => {
    const next = await einvoicingApi.localValidatorSettings();
    if (!current()) return;
    if (!validValidatorSettings(next)) {
      setStale(true);
      return;
    }
    setSettings(next);
    setStale(false);
    setEdits(undefined);
    setResults(new Map());
  }), [run]);

  useEffect(() => {
    void load();
    return () => { operation.current++; };
  }, [load]);

  function discard() {
    setEdits(undefined);
    setError("");
  }
  useEffect(() => dirty ? registerUnsavedDiscardHandler(discard) : undefined, [dirty]);

  function save() {
    if (!settings || !draft || !canSave || stale || busy) return;
    void run("saving", async current => {
      const next = await einvoicingApi.saveLocalValidatorSettings({
        enabled: draft.enabled, ordered_ids: draft.ordered_ids, expected_revision: settings.revision,
      });
      if (!current()) return;
      if (!validValidatorSettings(next)) {
        setStale(true);
        return;
      }
      setSettings(next);
      setEdits(undefined);
      setSaved(true);
      setResults(previous => new Map([...previous].filter(([id, status]) => settings.rules_version === next.rules_version
        && status !== LocalValidatorStatus.Missing && status !== LocalValidatorStatus.NotExecutable
        && next.validators.some(v => v.id === id && v.status === LocalValidatorStatus.Available))));
    });
  }

  function test(ids: string[]) {
    if (!settings || stale || busy) return;
    void run("testing", async current => {
      setResults(previous => new Map([...previous].filter(([id]) => !ids.includes(id))));
      const outcome = await testValidators(ids, settings.rules_version, einvoicingApi.testLocalValidator, current,
        setTesting, result => setResults(previous => new Map(previous).set(result.id, result.status)));
      if (current() && outcome === "stale") setStale(true);
    });
  }

  function edit(changes: Partial<LocalValidatorDraft>) {
    if (!draft) return;
    setSaved(false);
    setEdits({ enabled: draft.enabled, ordered_ids: draft.ordered_ids, ...changes });
  }

  const ids = draft?.ordered_ids ?? [];
  const validators = orderedValidators(settings?.validators ?? [], ids);
  const passed = validators.filter(v => results.get(v.id) === LocalValidatorStatus.Passed).length;
  const empty = validators.length === 0;
  const disabled = !!busy || stale;

  return <Card className="mx-auto w-full max-w-4xl gap-4" data-dirty={dirty} aria-busy={!!busy}>
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>{tr("validator-local")}</CardTitle>
        <RefreshButton label={tr("common-refresh")} loading={busy === "loading"} disabled={!!busy}
          onRefresh={async () => { if (await confirmUnsavedChanges(dirty)) await load(); }} />
      </div>
      <CardDescription>{tr("validator-scope")}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {stale && <FeedbackAlert tone="warning">{tr("validator-stale")}</FeedbackAlert>}
      {saved && <FeedbackAlert tone="success">{tr("gui-saved")}</FeedbackAlert>}
      {settings && draft && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={draft.enabled} disabled={disabled || empty}
              onCheckedChange={enabled => edit({ enabled })} />
            {tr("validator-enable")}
          </label>
          <Badge variant="outline">{tr("validator-rules", { version: settings.rules_version })}</Badge>
        </div>
        {!empty && <>
          {settings.using_server_defaults && <FeedbackAlert>{tr("validator-defaults")}</FeedbackAlert>}
          <p className="text-sm text-muted-foreground">{tr("validator-order")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" disabled={disabled} onClick={() => test(validators.map(v => v.id))}>
              <FlaskConical />{tr("validator-test-all")}
            </Button>
            <p className="min-w-48 flex-1 text-sm text-muted-foreground">{tr("validator-samples")}</p>
          </div>
          {!disabled && results.size === validators.length && <FeedbackAlert tone={passed === validators.length ? "success" : "warning"}>
            {tr("validator-summary", { passed, count: validators.length })}
          </FeedbackAlert>}
          <ul className="divide-y rounded-lg border">
            {validators.map(v => {
              const index = ids.indexOf(v.id);
              const selected = index !== -1;
              return <li key={v.id} className="flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-48 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex min-w-0 items-center gap-2 text-sm font-medium">
                      <Checkbox checked={selected} disabled={disabled} onCheckedChange={checked =>
                        edit({ ordered_ids: validatorOrder(ids, v.id, checked === true ? "select" : "remove") })} />
                      <span className="break-all">{v.name}</span>
                    </label>
                    {selected && <Badge variant={index === 0 ? "default" : "secondary"}>
                      {index === 0 ? tr("validator-primary") : tr("validator-backup", { number: index })}
                    </Badge>}
                  </div>
                  <TestStatus testing={testing === v.id} status={results.get(v.id) ?? v.status} />
                </div>
                <div className="ml-auto flex items-center gap-1">
                  {selected && <>
                    <Button variant="ghost" size="icon-sm" aria-label={tr("validator-up", { name: v.name })}
                      disabled={disabled || index === 0} onClick={() => edit({ ordered_ids: validatorOrder(ids, v.id, "up") })}>
                      <ArrowUp />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={tr("validator-down", { name: v.name })}
                      disabled={disabled || index === ids.length - 1} onClick={() => edit({ ordered_ids: validatorOrder(ids, v.id, "down") })}>
                      <ArrowDown />
                    </Button>
                  </>}
                  <Button size="sm" variant="outline" disabled={disabled} onClick={() => test([v.id])}
                    aria-label={tr("validator-test-name", { name: v.name })}>{tr("validator-test")}</Button>
                </div>
              </li>;
            })}
          </ul>
          {draft.enabled && !ids.length && <FeedbackAlert tone="warning">{tr("validator-required")}</FeedbackAlert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" disabled={!!busy || !dirty} onClick={discard}>{tr("common-discard")}</Button>
            <Button size="sm" disabled={disabled || !canSave} onClick={save}>
              {tr(busy === "saving" ? "common-saving" : "common-save")}
            </Button>
          </div>
        </>}
        <SetupInstructions empty={empty} />
      </>}
    </CardContent>
  </Card>;
}
