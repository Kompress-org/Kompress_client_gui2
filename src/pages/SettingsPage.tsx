import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { api, notifyEndpointChanged } from "@/api/tauri";
import { useAuth, useConnection, useWorkspace } from "@/stores/app";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { applyResolvedTheme, applyTheme, isDarkTheme, themeFor } from "@/lib/theme";
import { applyTypography } from "@/lib/typography";
import { getCuratedThemes } from "@/lib/themeCatalog";
import { ThemePreviewCard } from "@/components/ThemePreviewCard";
import { DEFAULT_SETTINGS, settingsDraftFromResponse, type SettingsDraft } from "@/lib/settings/config";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/lib/unsaved";
import { setLanguage, translate as tr, translateError, useTranslation } from "@/i18n";
import { showErrorDialog } from "@/lib/errorDialog";

const unsavedToastId = "settings-unsaved";
const themeToastId = "settings-theme-preview";
const sessionDraftKey = "settings:session-draft";
const fontSizeOptions = Array.from({ length: 15 }, (_, index) => 24 - index);
const settingsTabs = ["appearance", "record", "connection", "language", "account"] as const;
type SettingsTab = typeof settingsTabs[number];

function settingsTabFromQuery(value: string | null): SettingsTab {
  return settingsTabs.includes(value as SettingsTab) ? value as SettingsTab : "appearance";
}

function recordNavigationModeLabel(mode: string) {
  if (mode === "id") return tr("table-navigation-mode-id");
  if (mode === "position") return tr("record-inspector-position");
  if (mode === "inherit") return tr("msg-inherit");
  return mode;
}

function sameSettings(left: SettingsDraft, right: SettingsDraft) {
  return left.theme === right.theme
    && left.language === right.language
    && left.fontFamily === right.fontFamily
    && left.fontSize === right.fontSize
    && left.gpu === right.gpu
    && left.endpoint === right.endpoint;
}

let themeRequest = 0;

function applyThemeId(theme: string) {
  const request = ++themeRequest;
  api.resolveTheme(theme).then((resolved) => {
    if (request === themeRequest) applyResolvedTheme(resolved);
  }).catch(() => {
    if (request !== themeRequest) return;
    applyTheme(themeFor(theme));
    document.documentElement.classList.toggle("dark", isDarkTheme(theme));
  });
}

function readSessionDraft(fallback: SettingsDraft): SettingsDraft {
  try {
    const stored = JSON.parse(sessionStorage.getItem(sessionDraftKey) ?? "null");
    if (!stored || typeof stored !== "object") return fallback;
    return {
      theme: typeof stored.theme === "string" ? stored.theme : fallback.theme,
      language: typeof stored.language === "string" ? stored.language : fallback.language,
      fontFamily: typeof stored.fontFamily === "string" ? stored.fontFamily : fallback.fontFamily,
      fontSize: typeof stored.fontSize === "number" ? stored.fontSize : fallback.fontSize,
      gpu: typeof stored.gpu === "boolean" ? stored.gpu : fallback.gpu,
      endpoint: typeof stored.endpoint === "string" ? stored.endpoint : fallback.endpoint,
    };
  } catch {
    return fallback;
  }
}

function storeSessionDraft(draft: SettingsDraft | null) {
  try {
    if (draft) sessionStorage.setItem(sessionDraftKey, JSON.stringify(draft));
    else sessionStorage.removeItem(sessionDraftKey);
  } catch {}
}

async function writeSettings(candidate: SettingsDraft) {
  const endpoint = candidate.endpoint.trim();
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(tr("msg-unsupported-protocol"));
  } catch {
    throw new Error(tr("msg-enter-a-valid-http-or-https-grpc-endpoint"));
  }

  const snapshot = { ...candidate, endpoint };
  const connection = useConnection.getState();
  const previousEndpoint = connection.endpoint;
  if (snapshot.endpoint !== previousEndpoint) await api.setEndpoint(snapshot.endpoint);
  try {
    await api.saveSettings({
      "colors.theme": snapshot.theme,
      "gui.font_family": snapshot.fontFamily,
      "gui.font_size": snapshot.fontSize,
      "gui.use_gpu_renderer": snapshot.gpu,
      "i18n.language": snapshot.language,
      "connection.grpc_endpoint": snapshot.endpoint,
    });
  } catch (error) {
    if (snapshot.endpoint !== previousEndpoint) await api.setEndpoint(previousEndpoint).catch(() => {});
    throw error;
  }

  try { localStorage.setItem("app:theme", snapshot.theme); } catch {}
  connection.setEndpoint(snapshot.endpoint);
  if (snapshot.endpoint !== previousEndpoint) notifyEndpointChanged();
  return snapshot;
}

export default function SettingsPage() {
  const auth = useAuth();
  const conn = useConnection();
  const ws = useWorkspace();
  const nav = useNavigate();
  const { language, t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => settingsTabFromQuery(requestedTab));
  const recordPath = ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}/${ws.selectedTable}` : "";
  const [recordGlobalMode, setRecordGlobalMode] = useState<"id" | "position">("id");
  const [recordTableMode, setRecordTableMode] = useState<"inherit" | "id" | "position">("inherit");
  const [recordEffectiveMode, setRecordEffectiveMode] = useState<"id" | "position">("id");
  const [recordSettingsBusy, setRecordSettingsBusy] = useState(false);
  const [recordSettingsError, setRecordSettingsError] = useState("");
  const [themes, setThemes] = useState<string[]>([]);
  const [draft, setDraft] = useState<SettingsDraft>({ ...DEFAULT_SETTINGS, endpoint: conn.endpoint });
  const [saved, setSaved] = useState<SettingsDraft>({ ...DEFAULT_SETTINGS, endpoint: conn.endpoint });
  const [loaded, setLoaded] = useState(false);
  const [settingsLoadError, setSettingsLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [themeSearch, setThemeSearch] = useState("");
  const [showAllThemes, setShowAllThemes] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNext, setPwNext] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwOk, setPwOk] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const savedRef = useRef(saved);
  const draftRef = useRef(draft);
  const loadedRef = useRef(false);
  const confirmedNavigationDiscardRef = useRef(false);

  useEffect(() => {
    setActiveTab(settingsTabFromQuery(requestedTab));
  }, [requestedTab]);

  useEffect(() => {
    const lookupPath = recordPath || "__settings__/__default__";
    let cancelled = false;
    setRecordSettingsBusy(true);
    setRecordSettingsError("");
    api.getRecordNavigation(lookupPath)
      .then((config) => {
        if (cancelled) return;
        setRecordGlobalMode(config.global);
        setRecordTableMode(config.table_override ?? "inherit");
        setRecordEffectiveMode(config.effective);
      })
      .catch((error: any) => !cancelled && setRecordSettingsError(translateError(error)))
      .finally(() => !cancelled && setRecordSettingsBusy(false));
    return () => { cancelled = true; };
  }, [recordPath]);

  async function updateGlobalRecordMode(mode: "id" | "position") {
    setRecordSettingsBusy(true);
    setRecordSettingsError("");
    try {
      await api.setDefaultRecordNavigation(mode);
      setRecordGlobalMode(mode);
      const config = recordPath ? await api.getRecordNavigation(recordPath) : null;
      if (config) {
        setRecordTableMode(config.table_override ?? "inherit");
        setRecordEffectiveMode(config.effective);
      }
      toast.success(tr("msg-record-navigation-updated"));
    } catch (error: any) {
      setRecordSettingsError(translateError(error));
    } finally {
      setRecordSettingsBusy(false);
    }
  }

  async function updateTableRecordMode(mode: "inherit" | "id" | "position") {
    if (!recordPath) return;
    setRecordSettingsBusy(true);
    setRecordSettingsError("");
    try {
      const config = await api.setRecordNavigation(recordPath, mode);
      setRecordGlobalMode(config.global);
      setRecordTableMode(config.table_override ?? "inherit");
      setRecordEffectiveMode(config.effective);
      toast.success(tr("msg-table-navigation-updated"), { description: tr("dynamic-recordpath-now-uses-effective-navigation", { recordPath: recordPath, effective: config.effective }) });
    } catch (error: any) {
      setRecordSettingsError(translateError(error));
    } finally {
      setRecordSettingsBusy(false);
    }
  }

  useEffect(() => {
    toast.dismiss(unsavedToastId);
    let cancelled = false;
    setSettingsLoadError("");
    Promise.all([
      api.getSettings(),
      api.getEndpoint().catch(() => conn.endpoint),
      api.listThemes().catch(() => ["ayu_dark", "ayu_light", "catppuccin_mocha"]),
    ]).then(([settings, runtimeEndpoint, availableThemes]) => {
      if (cancelled) return;
      const configured = settingsDraftFromResponse(settings, runtimeEndpoint);
      const next = readSessionDraft(configured);
      setDraft(next);
      setSaved(configured);
      draftRef.current = next;
      savedRef.current = configured;
      loadedRef.current = true;
      setThemes(availableThemes);
      setLoaded(true);
      setLanguage(configured.language);
      if (!sameSettings(next, configured)) applyThemeId(next.theme);
    }).catch((error: any) => {
      if (cancelled) return;
      setLoaded(false);
      setSettingsLoadError(translateError(error));
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    savedRef.current = saved;
  }, [saved]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => registerUnsavedDiscardHandler(() => {
    confirmedNavigationDiscardRef.current = true;
    draftRef.current = { ...savedRef.current, theme: draftRef.current.theme };
    storeSessionDraft(sameSettings(draftRef.current, savedRef.current) ? null : draftRef.current);
  }), []);

  useEffect(() => () => {
    if (loadedRef.current && draftRef.current.theme !== savedRef.current.theme) {
      const sessionDraft = { ...draftRef.current };
      const theme = sessionDraft.theme;
      toast.info(tr("theme-keep-preview"), {
        id: unsavedToastId,
        description: tr("theme-keep-preview-description", { theme }),
        className: "theme-preview-toast",
        duration: Infinity,
        action: {
          label: tr("theme-keep-preview-action"),
          onClick: () => void api.saveSettings({ "colors.theme": theme })
            .then(() => {
              try { localStorage.setItem("app:theme", theme); } catch {}
              storeSessionDraft(sameSettings(sessionDraft, { ...savedRef.current, theme }) ? null : sessionDraft);
              toast.success(tr("msg-settings-saved"));
            })
            .catch((error: any) => showErrorDialog(translateError(error), tr("msg-settings-were-not-saved"))),
        },
        cancel: { label: tr("msg-dismiss"), onClick: () => {} },
      });
      return;
    }
    if (confirmedNavigationDiscardRef.current || !loadedRef.current || sameSettings(draftRef.current, savedRef.current)) return;
    const sessionDraft = { ...draftRef.current };
    toast.warning(tr("msg-settings-are-not-saved-to-disk"), {
      id: unsavedToastId,
      description: tr("msg-your-draft-is-kept-for-this-session-save-it-to-config-t"),
      duration: Infinity,
      action: {
        label: tr("msg-save"),
        onClick: () => void writeSettings(sessionDraft)
          .then(() => {
            storeSessionDraft(null);
            toast.success(tr("msg-settings-saved"), { description: tr("msg-your-changes-were-written-to-config-toml") });
          })
          .catch((error: any) => showErrorDialog(translateError(error), tr("msg-settings-were-not-saved"))),
      },
      cancel: { label: tr("msg-dismiss"), onClick: () => {} },
      classNames: {
        cancelButton: "bg-warning text-warning-foreground hover:bg-warning/90",
      },
    });
  }, []);

  const isDirty = loaded && !sameSettings(draft, saved);
  const themeChanged = loaded && draft.theme !== saved.theme;
  useEffect(() => {
    if (!themeChanged || saving) return;
    const timer = window.setTimeout(() => {
      toast.info(tr("theme-keep-preview"), {
        id: themeToastId,
        description: tr("theme-keep-preview-description", { theme: draft.theme }),
        className: "theme-preview-toast",
        duration: Infinity,
        action: {
          label: tr("theme-keep-preview-action"),
          onClick: () => void persistSettings({ ...savedRef.current, theme: draftRef.current.theme }),
        },
        cancel: { label: tr("msg-dismiss"), onClick: () => {} },
      });
    }, 30_000);
    return () => {
      window.clearTimeout(timer);
      toast.dismiss(themeToastId);
    };
  }, [themeChanged, draft.theme, saving, language]);

  const curatedThemes = useMemo(() => getCuratedThemes(), [language]);
  const curatedIds = useMemo(() => new Set(curatedThemes.map((theme) => theme.id)), [curatedThemes]);
  const extraThemes = useMemo(() => themes.filter((theme) => !curatedIds.has(theme)), [themes, curatedIds]);
  const filteredCurated = useMemo(() => {
    const query = themeSearch.trim().toLowerCase();
    if (!query) return curatedThemes;
    return curatedThemes.filter((theme) => theme.id.toLowerCase().includes(query) || theme.label.toLowerCase().includes(query));
  }, [themeSearch, curatedThemes]);
  const filteredExtra = useMemo(() => {
    const query = themeSearch.trim().toLowerCase();
    if (!query) return extraThemes;
    return extraThemes.filter((theme) => theme.toLowerCase().includes(query));
  }, [themeSearch, extraThemes]);

  useEffect(() => {
    if (!loaded) return;
    storeSessionDraft(isDirty ? draft : null);
  }, [draft, isDirty, loaded]);

  useEffect(() => {
    if (loaded) applyTypography(draft);
  }, [draft.fontFamily, draft.fontSize, loaded]);

  function updateDraft(patch: Partial<SettingsDraft>) {
    confirmedNavigationDiscardRef.current = false;
    setDraft((current) => ({ ...current, ...patch }));
  }

  function previewTheme(theme: string) {
    updateDraft({ theme });
    applyThemeId(theme);
  }

  async function persistSettings(candidate: SettingsDraft = draft) {
    if (saving || !loaded) return;
    setSaving(true);
    try {
      const snapshot = await writeSettings(candidate);
      setLanguage(snapshot.language);
      savedRef.current = snapshot;
      setSaved(snapshot);
      if (sameSettings(draftRef.current, candidate)) {
        draftRef.current = snapshot;
        setDraft(snapshot);
        storeSessionDraft(null);
      }
      toast.success(tr("msg-settings-saved"), { description: tr("msg-your-changes-were-written-to-config-toml") });
    } catch (error: any) {
      showErrorDialog(translateError(error), tr("msg-settings-were-not-saved"));
    } finally {
      setSaving(false);
    }
  }

  function discardSettings() {
    draftRef.current = saved;
    setDraft(saved);
    applyThemeId(saved.theme);
    setConnectionResult("");
    setConnectionError("");
    storeSessionDraft(null);
    toast.info(tr("msg-changes-discarded"));
  }

  async function testConnection() {
    setTestingConnection(true);
    setConnectionResult("");
    setConnectionError("");
    try {
      const result = await api.testConnection(draft.endpoint.trim());
      setConnectionResult(result);
      toast.success(tr("msg-connection-successful"), { description: draft.endpoint.trim() });
    } catch (error: any) {
      const message = translateError(error);
      setConnectionError(message);
    } finally {
      setTestingConnection(false);
    }
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    if (!pwCurrent.trim()) { setPwError(tr("msg-current-password-is-required")); return; }
    if (pwNext.length < 8) { setPwError(tr("msg-new-password-must-be-at-least-8-characters")); return; }
    if (pwNext !== pwConfirm) { setPwError(tr("msg-passwords-do-not-match")); return; }
    if (pwNext === pwCurrent) { setPwError(tr("msg-new-password-must-differ-from-the-current-password")); return; }
    setPwBusy(true);
    setPwError("");
    setPwOk("");
    try {
      await api.changePassword(pwCurrent, pwNext, pwConfirm);
      setPwOk(tr("msg-password-changed"));
      setPwCurrent("");
      setPwNext("");
      setPwConfirm("");
    } catch (error: any) {
      setPwError(translateError(error));
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <div className="space-y-4" data-dirty={loaded && !sameSettings({ ...draft, theme: saved.theme }, saved) ? "true" : undefined}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight">{t("settings-title")}</h1>
          <p className="text-sm text-muted-foreground">{t("settings-description")}</p>
          <p className={`mt-1 text-xs ${isDirty ? "font-medium text-warning-text" : "text-muted-foreground"}`}>
            {!loaded ? (settingsLoadError ? t("settings-unavailable") : t("settings-loading")) : isDirty ? t("settings-unsaved") : t("settings-saved")}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
          <Button
            className="flex-1 sm:flex-none"
            variant="outline"
            disabled={!isDirty || saving}
            onClick={discardSettings}
          >
            {t("common-discard")}
          </Button>
          <Button
            className="flex-1 sm:flex-none"
            disabled={!isDirty || saving}
            onClick={() => void persistSettings()}
          >
            {saving ? t("common-saving") : t("settings-save-changes")}
          </Button>
        </div>
      </div>

      {settingsLoadError && (
        <Alert variant="destructive">
          <AlertDescription className="break-words">
            {tr("msg-settings-could-not-be-loaded-so-no-configuration-change")}
            {settingsLoadError}
          </AlertDescription>
        </Alert>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          const tab = settingsTabFromQuery(value);
          setActiveTab(tab);
          setSearchParams(tab === "appearance" ? {} : { tab });
        }}
        className="w-full"
      >
        <TabsList className="h-auto max-w-full flex-wrap">
          <TabsTrigger value="appearance">{t("settings-tab-appearance")}</TabsTrigger>
          <TabsTrigger value="record">{t("settings-tab-record")}</TabsTrigger>
          <TabsTrigger value="connection">{t("settings-tab-connection")}</TabsTrigger>
          <TabsTrigger value="language">{t("settings-tab-language")}</TabsTrigger>
          <TabsTrigger value="account">{t("settings-tab-account")}</TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{tr("gui-theme")}</CardTitle>
              <CardDescription>
                {tr("gui-select-a-theme-to-preview-it-immediately-it-is-only-per")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder={tr("gui-search-themes")}
                  value={themeSearch}
                  onChange={(event) => setThemeSearch(event.target.value)}
                  className="w-full min-w-0 sm:max-w-xs"
                />
                <span className="min-w-0 break-words text-xs text-muted-foreground">
                  {tr("msg-showing")}
                  {filteredCurated.length}
                  {" "}
                  {tr("msg-featured")}
                  {showAllThemes ? tr("dynamic-length-more", { length: filteredExtra.length }) : ""}
                  {" "}
                  {tr("msg-saved-2")}
                  <span className="break-all font-medium text-foreground">{saved.theme}</span>
                </span>
              </div>
              {themeChanged && (
                <Alert>
                  <AlertDescription>
                    {tr("gui-previewing")}
                    <span className="font-medium">{draft.theme}</span>
                    {tr("gui-save-changes-to-keep-it-or-discard-to-return-to")}
                    <span className="font-medium">{saved.theme}</span>
                    .
                  </AlertDescription>
                </Alert>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                {filteredCurated.map((theme) => (
                  <ThemePreviewCard
                    key={theme.id}
                    id={theme.id}
                    label={theme.label}
                    blurb={theme.blurb}
                    swatches={theme.swatches}
                    selected={saved.theme === theme.id}
                    active={draft.theme === theme.id}
                    onSelect={() => previewTheme(theme.id)}
                  />
                ))}
              </div>
              {filteredCurated.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  {tr("msg-no-featured-themes-match")}
                  {themeSearch}
                  ”.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowAllThemes((current) => !current)}>
                  {showAllThemes ? tr("msg-hide-all-themes") : tr("dynamic-show-all-themes-length", { length: extraThemes.length })}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {tr("gui-additional-themes-from-your-local-theme-directory")}
                </span>
              </div>
              {showAllThemes && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {tr("gui-all-themes")}
                  </div>
                  <div className="grid max-h-[320px] grid-cols-2 gap-2 overflow-auto p-1 md:grid-cols-4">
                    {filteredExtra.map((id) => (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        key={id}
                        onClick={() => previewTheme(id)}
                        className={`h-auto justify-start truncate px-2 py-1.5 font-mono ${saved.theme === id ? "border-primary" : ""} ${draft.theme === id ? "bg-accent ring-1 ring-primary" : ""}`}
                        title={tr("theme-preview", { theme: id })}
                      >
                        {id}
                      </Button>
                    ))}
                    {filteredExtra.length === 0 && (
                      <span className="col-span-full text-xs text-muted-foreground">
                        {tr("gui-no-themes-match")}
                      </span>
                    )}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/20 p-3">
                <div
                  className="h-10 flex-1 rounded"
                  style={{ background: "var(--background)", border: "1px solid var(--border)" }}
                />
                <div className="h-10 flex-1 rounded" style={{ background: "var(--primary)" }} />
                <div className="h-10 flex-1 rounded" style={{ background: "var(--muted)" }} />
                <span className="text-xs text-muted-foreground">{tr("gui-live-preview")}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{tr("gui-typography")}</CardTitle>
              <CardDescription>
                {tr("gui-choose-how-text-is-displayed-throughout-the-application")}
              </CardDescription>
            </CardHeader>
            <CardContent className="max-w-md space-y-4">
              <div className="space-y-2">
                <Label>{tr("gui-font-family")}</Label>
                <Select
                  value={draft.fontFamily || "default"}
                  onValueChange={(value) => updateDraft({ fontFamily: value === "default" ? "" : value })}
                >
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue placeholder={tr("gui-default")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">{tr("gui-default")}</SelectItem>
                    <SelectItem value="sans-serif">{tr("gui-sans-serif")}</SelectItem>
                    <SelectItem value="serif">{tr("gui-serif")}</SelectItem>
                    <SelectItem value="monospace">{tr("gui-monospace")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{tr("msg-font-size")}</Label>
                <Select
                  value={String(draft.fontSize)}
                  onValueChange={(value) => updateDraft({ fontSize: Number(value) })}
                >
                  <SelectTrigger className="w-24">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fontSizeOptions.map((fontSize) => (
                      <SelectItem key={fontSize} value={String(fontSize)}>{fontSize}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{tr("gui-rendering")}</CardTitle>
              <CardDescription>{tr("gui-configure-how-the-application-draws-its-interface")}</CardDescription>
            </CardHeader>
            <CardContent className="max-w-md">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{tr("gui-gpu-renderer")}</div>
                  <div className="text-xs text-muted-foreground">{tr("gui-takes-effect-after-restart")}</div>
                </div>
                <Switch checked={draft.gpu} onCheckedChange={(gpu) => updateDraft({ gpu })} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="record" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{tr("gui-record-navigation")}</CardTitle>
              <CardDescription>
                {tr("gui-choose-how-the-record-page-numbers-rows-these-settings-")}
              </CardDescription>
            </CardHeader>
            <CardContent className="max-w-lg space-y-5">
              {recordSettingsError && (
                <Alert variant="destructive">
                  <AlertDescription className="break-words">{recordSettingsError}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-2">
                <Label>{tr("gui-default-for-all-tables")}</Label>
                <Select
                  value={recordGlobalMode}
                  disabled={recordSettingsBusy}
                  onValueChange={(value: "id" | "position") => void updateGlobalRecordMode(value)}
                >
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="id">{tr("gui-id-stable-row-ids-gaps-remain")}</SelectItem>
                    <SelectItem value="position">{tr("gui-position-contiguous-visible-rows")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 border-t pt-4">
                <Label>{tr("gui-selected-table")}</Label>
                {recordPath ? (
                  <>
                    <div className="break-all font-mono text-xs text-muted-foreground">{recordPath}</div>
                    <Select
                      value={recordTableMode}
                      disabled={recordSettingsBusy}
                      onValueChange={(value: "inherit" | "id" | "position") => void updateTableRecordMode(value)}
                    >
                      <SelectTrigger className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inherit">
                          {tr("msg-use-default")}
                          {recordNavigationModeLabel(recordGlobalMode)}
                          )
                        </SelectItem>
                        <SelectItem value="id">{tr("gui-id-stable-row-ids")}</SelectItem>
                        <SelectItem value="position">{tr("gui-position-contiguous-visible-rows")}</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {tr("gui-effective-mode")}
                      <span className="font-medium text-foreground">
                        {recordNavigationModeLabel(recordEffectiveMode)}
                      </span>
                      {tr("gui-reopen-the-record-page-to-use-the-updated-mode")}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {tr("gui-select-a-table-first-then-return-here-to-set-its-overri")}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="connection" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{tr("login-backend")}</CardTitle>
              <CardDescription>
                {tr("gui-change-the-grpc-endpoint-test-the-draft-then-save-it-wi")}
              </CardDescription>
            </CardHeader>
            <CardContent className="max-w-lg space-y-3">
              <div className="min-w-0 space-y-2">
                <Label>{tr("gui-grpc-endpoint")}</Label>
                <Input
                  className="w-full min-w-0"
                  value={draft.endpoint}
                  onChange={(event) => {
                    updateDraft({ endpoint: event.target.value });
                    setConnectionResult("");
                    setConnectionError("");
                  }}
                  placeholder={tr("gui-http-1-50051")}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="outline"
                  disabled={testingConnection || !draft.endpoint.trim()}
                  onClick={() => void testConnection()}
                >
                  {testingConnection ? tr("msg-testing") : tr("msg-test-connection")}
                </Button>
                {connectionResult && (
                  <span className="text-xs text-success-text">{tr("gui-connection-ready")}</span>
                )}
                {connectionError && (
                  <Alert variant="destructive">
                    <AlertDescription>{connectionError}</AlertDescription>
                  </Alert>
                )}
              </div>
              <div className="break-words text-xs text-muted-foreground">
                {tr("gui-active-endpoint")}
                <span className="break-all font-mono">{conn.endpoint}</span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="language" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("settings-tab-language")}</CardTitle>
              <CardDescription>{t("settings-language-description")}</CardDescription>
            </CardHeader>
            <CardContent className="max-w-md space-y-3">
              <Select
                value={draft.language}
                onValueChange={(language) => updateDraft({ language: language as SettingsDraft["language"] })}
              >
                <SelectTrigger className="w-full min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">{tr("gui-english")}</SelectItem>
                  <SelectItem value="sk">{tr("gui-slovencina")}</SelectItem>
                  <SelectItem value="cs">{tr("gui-cestina")}</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="account" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("settings-account")}</CardTitle>
              <CardDescription>
                {t("settings-account-description", { username: auth.username, role: auth.role })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                variant="destructive"
                onClick={async () => {
                  if (!confirmDiscardUnsavedChanges()) return;
                  await api.logout();
                  auth.clear();
                  ws.clearRecordBuffers();
                  nav("/login", { replace: true });
                }}
              >
                {t("nav-sign-out")}
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("settings-change-password")}</CardTitle>
              <CardDescription>{t("settings-change-password-description")}</CardDescription>
            </CardHeader>
            <CardContent className="max-w-md space-y-3">
              {pwError && (
                <Alert variant="destructive">
                  <AlertDescription className="break-words">{pwError}</AlertDescription>
                </Alert>
              )}
              {pwOk && (
                <Alert>
                  <AlertDescription>{pwOk}</AlertDescription>
                </Alert>
              )}
              <form onSubmit={submitPassword} className="space-y-3">
                <div className="space-y-2">
                  <Label>{t("field-current-password")}</Label>
                  <Input
                    type="password"
                    value={pwCurrent}
                    onChange={(event) => setPwCurrent(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("field-new-password")}</Label>
                  <Input type="password" value={pwNext} onChange={(event) => setPwNext(event.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>{t("field-confirm-new-password")}</Label>
                  <Input
                    type="password"
                    value={pwConfirm}
                    onChange={(event) => setPwConfirm(event.target.value)}
                  />
                </div>
                <Button type="submit" disabled={pwBusy}>
                  {pwBusy ? t("common-saving") : t("settings-change-password")}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
