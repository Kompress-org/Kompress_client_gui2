import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { aiHelperApi, type AiHelperConfig, type AiProviderKind, type AiProviderPreset, type ConnectionTestResult, type ModelInfo } from "@/ai_helper/api";
import { approveSavedKeyDestination } from "./savedKeyDestination";
import { currentGeneration } from "@/connection_management/context";
import { requestConfirm } from "@/shared/utils/confirmService";
import { translateError, useTranslation } from "@/i18n";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { uiText } from "@/shared/utils/uiText";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { reviewAiSave, removeKeyConfirmation } from "./settingsConfirmation";
import { hasReplacementKey } from "./savedKeyDestination";
import { useAiHelper } from "./store";

type TestOutcome = { result: ConnectionTestResult } | { error: string };

/** Saves on its own: the AI Helper settings live outside the settings page draft. */
export function AiHelperSettingsTab() {
  const { t } = useTranslation();
  const [presets, setPresets] = useState<AiProviderPreset[]>([]);
  const [draft, setDraft] = useState<AiHelperConfig | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [test, setTest] = useState<TestOutcome | null>(null);
  const requesting = useRef(false);
  const draftRevision = useRef(0);
  useLayoutEffect(() => () => { draftRevision.current++; }, [draft, apiKey]);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "test" | "models" | "key">("");
  const guard = useGuardedAction(draft, presets, apiKey, busy);
  // Key status answers can arrive after the user picked yet another provider.
  const providerRef = useRef<AiProviderKind | null>(null);

  useEffect(() => {
    let current = true;
    Promise.all([aiHelperApi.aiHelperGetConfig(), aiHelperApi.aiHelperPresets()]).then(([view, list]) => {
      if (!current) return;
      providerRef.current = view.config.provider;
      setPresets(list);
      setDraft(view.config);
      setHasKey(view.has_api_key);
    }).catch((error) => { if (current) setLoadError(translateError(error)); });
    return () => { current = false; };
  }, []);

  if (loadError) return <ErrorAlert>{loadError}</ErrorAlert>;
  if (!draft) return <LoadingStatus label={t("app-loading")} />;

  const preset = presets.find((item) => item.kind === draft.provider);
  const keyRequired = preset?.requires_api_key ?? true;
  const update = (change: Partial<AiHelperConfig>) => {
    setDraft({ ...draft, ...change });
    setTest(null);
  };

  const changeProvider = (provider: AiProviderKind) => {
    const next = presets.find((item) => item.kind === provider);
    const custom = provider === "custom_open_ai";
    providerRef.current = provider;
    setDraft({
      ...draft,
      provider,
      base_url: next?.default_base_url || (custom ? draft.base_url : ""),
      model: next?.default_model || (custom ? draft.model : ""),
    });
    setApiKey("");
    setModels([]);
    setTest(null);
    setHasKey(false);
    aiHelperApi.aiHelperProviderKeyStatus(provider)
      .then((saved) => { if (providerRef.current === provider) setHasKey(saved); })
      .catch(() => undefined);
  };

  const applyView = (view: { config: AiHelperConfig; has_api_key: boolean }) => {
    providerRef.current = view.config.provider;
    setDraft(view.config);
    setHasKey(view.has_api_key);
    setApiKey("");
    void useAiHelper.getState().refreshStatus();
  };

  const save = () => guard(async current => {
    try {
      return await reviewAiSave(draft, presets, apiKey, aiHelperApi, current);
    } catch (error) {
      if (current()) toast.error(translateError(error));
      return false;
    }
  }, async () => {
    setBusy("save");
    try {
      applyView(await aiHelperApi.aiHelperSaveConfig(draft, hasReplacementKey(apiKey) ? apiKey : null, false));
      toast.success(t("ai-helper-saved"));
    } catch (error) {
      toast.error(translateError(error));
    } finally { setBusy(""); }
  });

  const removeKey = () => guard(removeKeyConfirmation(preset?.label || draft.provider), async () => {
    setBusy("key");
    try {
      await aiHelperApi.aiHelperDeleteApiKey(draft.provider);
      setHasKey(false);
      setApiKey("");
      setTest(null);
      void useAiHelper.getState().refreshStatus();
      toast.success(t("ai-helper-key-removed"));
    } catch (error) {
      toast.error(translateError(error));
    } finally { setBusy(""); }
  });

  const providerRequest = async (action: "test" | "models") => {
    if (requesting.current || busy) return;
    requesting.current = true;
    const revision = draftRevision.current;
    const generation = currentGeneration();
    const current = () => revision === draftRevision.current && generation === currentGeneration();
    setBusy(action);
    try {
      if (!await approveSavedKeyDestination(draft, presets, apiKey, aiHelperApi, current, origin => requestConfirm({
        title: t("ai-helper-send-key-title"),
        description: t("ai-helper-send-key-detail", { provider: preset?.label ?? draft.provider, origin }),
        confirmLabel: action === "test" ? t("ai-helper-test") : t("ai-helper-fetch-models"), tone: "warning",
      })) || !current()) return;
      if (action === "test") {
        setTest(null);
        const result = await aiHelperApi.aiHelperTestConnection(draft, apiKey || null);
        if (current()) setTest({ result });
      } else {
        const list = await aiHelperApi.aiHelperListModels(draft, apiKey || null);
        if (!current()) return;
        setModels(list);
        if (list.length === 0) toast.info(t("ai-helper-no-models"));
      }
    } catch (error) {
      if (!current()) return;
      if (action === "test") setTest({ error: translateError(error) });
      else toast.error(translateError(error));
    } finally {
      requesting.current = false;
      setBusy("");
    }
  };

  const keyBadge = !keyRequired
    ? <Badge variant="outline">{t("ai-helper-key-not-required")}</Badge>
    : hasKey
      ? <Badge variant="secondary">{t("ai-helper-key-saved")}</Badge>
      : <Badge variant="destructive">{t("ai-helper-key-required")}</Badge>;

  return (
    <Card>
      <CardHeader className="max-sm:px-4">
        <CardTitle>{t("ai-helper-title")}</CardTitle>
      </CardHeader>
      <CardContent className="max-w-xl space-y-5 max-sm:px-4" inert={busy === "save" || busy === "key"}>
        <FeedbackAlert tone="info">{t("ai-helper-privacy")}</FeedbackAlert>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <Label htmlFor="ai-helper-enabled">{t("ai-helper-enable")}</Label>
          <Switch id="ai-helper-enabled" checked={draft.enabled} onCheckedChange={(enabled) => update({ enabled })} />
        </div>

        <div className="space-y-2">
          <Label>{t("ai-helper-provider")}</Label>
          <Select value={draft.provider} onValueChange={(value) => changeProvider(value as AiProviderKind)}>
            <SelectTrigger className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {presets.map((item) => <SelectItem key={item.kind} value={item.kind}>{item.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="ai-helper-base-url">{t("ai-helper-base-url")}</Label>
          <Input
            id="ai-helper-base-url"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            value={draft.base_url}
            placeholder={preset?.default_base_url}
            onChange={(event) => update({ base_url: event.target.value })}
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="ai-helper-api-key">{t("ai-helper-api-key")}</Label>
            {keyBadge}
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              id="ai-helper-api-key"
              type="password"
              autoComplete="off"
              className="min-w-0 flex-1"
              value={apiKey}
              placeholder={t(hasKey ? "ai-helper-api-key-replace" : "ai-helper-api-key-placeholder")}
              onChange={(event) => { setApiKey(event.target.value); setTest(null); }}
            />
            {hasKey && (
              <Button variant="outline" disabled={busy !== ""} onClick={removeKey}>{t("ai-helper-remove-key")}</Button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="ai-helper-model">{t("ai-helper-model")}</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="ai-helper-model"
              className="min-w-0 flex-1"
              autoCapitalize="none"
              spellCheck={false}
              value={draft.model}
              placeholder={preset?.default_model}
              onChange={(event) => update({ model: event.target.value })}
            />
            {preset?.supports_model_listing && (
              <Button variant="outline" disabled={busy !== ""} onClick={() => void providerRequest("models")}>
                {busy === "models" ? t("ai-helper-fetching-models") : t("ai-helper-fetch-models")}
              </Button>
            )}
          </div>
          {models.length > 0 && (
            <Select value={models.some((model) => model.id === draft.model) ? draft.model : ""} onValueChange={(model) => update({ model })}>
              <SelectTrigger className="w-full min-w-0">
                <SelectValue placeholder={t("ai-helper-pick-model")} />
              </SelectTrigger>
              <SelectContent>
                {models.map((model) => <SelectItem key={model.id} value={model.id}>{model.label || model.id}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 max-sm:flex-nowrap">
          <div className="min-w-0 max-sm:flex-1">
            <Label htmlFor="ai-helper-admin-tools">{t("ai-helper-admin-tools")}</Label>
            <div className={uiText.hint}>{t("ai-helper-admin-tools-description")}</div>
          </div>
          <Switch
            id="ai-helper-admin-tools"
            checked={draft.include_admin_tools}
            onCheckedChange={(include_admin_tools) => update({ include_admin_tools })}
          />
        </div>

        {test && ("error" in test
          ? <ErrorAlert>{test.error}</ErrorAlert>
          : test.result.ok
            ? <FeedbackAlert tone="success">{t("ai-helper-test-ok", { model: test.result.model, latency: test.result.latency_ms })}</FeedbackAlert>
            : <ErrorAlert>{test.result.message}</ErrorAlert>)}

        <div className="flex flex-wrap gap-2 max-sm:[&>button]:min-h-10 max-sm:[&>button]:flex-1">
          <Button variant="outline" disabled={busy !== ""} onClick={() => void providerRequest("test")}>
            {busy === "test" ? t("ai-helper-testing") : t("ai-helper-test")}
          </Button>
          <Button disabled={busy !== ""} onClick={save}>
            {busy === "save" ? t("ai-helper-saving") : t("ai-helper-save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
