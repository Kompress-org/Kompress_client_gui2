import { useKeybindingSettings } from "@/shared/keybindings/keybindingSettings";
import type { KeybindingsSettings } from "@/diagnostics/settings/config";
import { AccountingTransferSettings } from "@/modules/accounting/components/AccountingTransferSettings";
import { SecurityPolicyPanel } from "@/auth/two_factor/SecurityPolicyPanel";
import { SshKeysPanel } from "@/auth/ssh_auth/SshKeysPanel";
import { AuthenticatorPanel } from "@/auth/two_factor/AuthenticatorPanel";
import ConnectionsPage from "@/connection_management/ConnectionsPage";
import { DevicesPanel } from "@/connection_management/DevicesPanel";
import { AiHelperSettingsTab } from "@/ai_helper/AiHelperSettingsTab";
import { CursorZoomSettingsCard, useCursorZoom } from "@/cursor_zoom";
import { PageLayout, PageHeaderRow } from "@/shared/layout/PageLayout";
import { Toolbar, ToolbarField } from "@/shared/layout/Toolbar";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { diagnosticsApi } from "@/diagnostics/api";
import { tablesApi } from "@/tables/api";
import { connectionsApi } from "@/connection_management/api";
import { authApi } from "@/auth/api";
import { invalidateRecordNavigation } from "@/records/lib/recordPrefetch";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { useWorkspace } from "@/workspace/store";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Button } from "@/shared/ui/button";
import { PendingLabel } from "@/shared/ui/pending-label";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { TabsContent } from "@/shared/ui/tabs";
import { Switch } from "@/shared/ui/switch";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import type { ConfigIssue } from "@/diagnostics/settings/config";
import { configIssueLine, configIssueText } from "@/diagnostics/settings/configIssues";
import { loadTheme } from "@/shared/theme/theme";
import { applyTypography } from "@/shared/theme/typography";
import { applyRecordSize, RECORD_SIZES } from "@/records/recordSize/recordSize";
import { getCuratedThemes } from "@/shared/theme/themeCatalog";
import { ThemePreviewCard } from "@/shared/theme/ThemePreviewCard";
import { DEFAULT_SETTINGS, settingsDraftFromResponse, type SettingsDraft } from "@/diagnostics/settings/config";
import { useSignOut } from "@/auth/useSignOut";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { setLanguage, translate as tr, translateError, useTranslation } from "@/i18n";
import { showErrorDialog } from "@/shared/utils/errorDialog";
import { uiText } from "@/shared/utils/uiText";
import { PageHeader } from "@/shared/layout/PageHeader";
import { Hint } from "@/shared/ui/hint";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";

const unsavedToastId = "settings-unsaved";
const themeToastId = "settings-theme-preview";
const sessionDraftKey = "settings:session-draft";
const fontSizeOptions = Array.from({ length: 15 }, (_, index) => 24 - index);
const settingsTabs = ["appearance", "record", "connection", "language", "account", "security", "accounting", "ai"] as const;
type SettingsTab = typeof settingsTabs[number];
const securityTabs = ["rules", "devices", "authenticator", "password", "ssh"] as const;
type SecurityTab = typeof securityTabs[number];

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
    && left.recordSize === right.recordSize
    && left.gpu === right.gpu
    && left.magnifierZoom === right.magnifierZoom
    && left.magnifierFollowCursor === right.magnifierFollowCursor;
}

/** The magnifier uses what config.toml holds, so it follows saves, not the unsaved draft. */
function applyMagnifier(settings: SettingsDraft) {
  useCursorZoom.getState().hydratePreferences({ defaultScale: settings.magnifierZoom / 100, followCursor: settings.magnifierFollowCursor });
}

function applyThemeId(theme: string) {
  return loadTheme(theme, diagnosticsApi.resolveTheme).then((result) => {
    if (result.status === "failed") showErrorDialog(translateError(result.error));
    return result;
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
      recordSize: typeof stored.recordSize === "number" ? stored.recordSize : fallback.recordSize,
      gpu: typeof stored.gpu === "boolean" ? stored.gpu : fallback.gpu,
      magnifierZoom: typeof stored.magnifierZoom === "number" && Number.isInteger(stored.magnifierZoom) && stored.magnifierZoom >= 125 && stored.magnifierZoom <= 400
        ? stored.magnifierZoom
        : fallback.magnifierZoom,
      magnifierFollowCursor: typeof stored.magnifierFollowCursor === "boolean" ? stored.magnifierFollowCursor : fallback.magnifierFollowCursor,
      endpoint: fallback.endpoint,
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
  const snapshot = { ...candidate, endpoint: useConnection.getState().endpoint };
  await diagnosticsApi.saveSettings({
    "colors.theme": snapshot.theme,
    "gui.font_family": snapshot.fontFamily,
    "gui.font_size": snapshot.fontSize,
    "gui.record_size": snapshot.recordSize,
    "gui.use_gpu_renderer": snapshot.gpu,
    "gui.magnifier_zoom": snapshot.magnifierZoom,
    "gui.magnifier_follow_cursor": snapshot.magnifierFollowCursor,
    "i18n.language": snapshot.language,
  });
  applyMagnifier(snapshot);
  try { localStorage.setItem("app:theme", snapshot.theme); } catch {}
  return snapshot;
}

export default function SettingsPage() {
  const keybindings = useKeybindingSettings((state) => state.value);
  const [presetSaving, setPresetSaving] = useState(false);
  const auth = useAuth();
  const signOut = useSignOut();
  const conn = useConnection();
  const ws = useWorkspace();
  const nav = useNavigate();
  const { language, t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSecurityTab = searchParams.get("section");
  const securityTab: SecurityTab = securityTabs.includes(requestedSecurityTab as SecurityTab) ? requestedSecurityTab as SecurityTab : "rules";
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
  const [configIssues, setConfigIssues] = useState<{ path: string; issues: ConfigIssue[] }>({ path: "", issues: [] });
  const [saving, setSaving] = useState(false);
  const [themeSearch, setThemeSearch] = useState("");
  const [showAllThemes, setShowAllThemes] = useState(false);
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
    tablesApi.getRecordNavigation(lookupPath)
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
      await tablesApi.setDefaultRecordNavigation(mode);
      invalidateRecordNavigation();
      setRecordGlobalMode(mode);
      const config = recordPath ? await tablesApi.getRecordNavigation(recordPath) : null;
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
      const config = await tablesApi.setRecordNavigation(recordPath, mode);
      invalidateRecordNavigation();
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
      diagnosticsApi.getSettings(),
      connectionsApi.getEndpoint().catch(() => conn.endpoint),
      diagnosticsApi.listThemes().catch(() => ["ayu_dark", "ayu_light", "catppuccin_mocha"]),
    ]).then(([settings, runtimeEndpoint, availableThemes]) => {
      if (cancelled) return;
      setConfigIssues({ path: settings.config_path, issues: settings.issues });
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
      applyMagnifier(configured);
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
          onClick: () => void diagnosticsApi.saveSettings({ "colors.theme": theme })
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
        cancelButton: "bg-warning text-warning-foreground hover:bg-warning hover:underline",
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

  useEffect(() => {
    if (loaded) applyRecordSize(draft.recordSize);
  }, [draft.recordSize, loaded]);

  function updateDraft(patch: Partial<SettingsDraft>) {
    confirmedNavigationDiscardRef.current = false;
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function previewTheme(theme: string) {
    const result = await applyThemeId(theme);
    if (result.status === "applied") updateDraft({ theme });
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
    storeSessionDraft(null);
    toast.info(tr("msg-changes-discarded"));
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    if (pwNext.length < 8) { setPwError(tr("msg-new-password-must-be-at-least-8-characters")); return; }
    if (pwNext !== pwConfirm) { setPwError(tr("msg-passwords-do-not-match")); return; }
    if (pwNext === pwCurrent) { setPwError(tr("msg-new-password-must-differ-from-the-current-password")); return; }
    setPwBusy(true);
    setPwError("");
    setPwOk("");
    try {
      await authApi.changePassword(pwCurrent, pwNext, pwConfirm);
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
    <PageLayout data-dirty={loaded && !sameSettings({ ...draft, theme: saved.theme }, saved) ? "true" : undefined}>
      <PageHeaderRow>
        <div className="min-w-0 flex-1">
          <PageHeader
            title={t("settings-title")}
            hint={activeTab === "security" ? "settings-security-description" : "settings-description"}
          />
          {(activeTab === "appearance" || activeTab === "language" || isDirty) && <p className={`mt-1 text-xs ${isDirty ? "font-medium text-warning-text" : "text-muted-foreground"}`}>
            {!loaded ? (settingsLoadError ? t("settings-unavailable") : t("settings-loading")) : isDirty ? t("settings-unsaved") : t("settings-saved")}
          </p>}
        </div>
        {(activeTab === "appearance" || activeTab === "language" || isDirty) && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
          <Button
            className="flex-1 max-sm:min-h-10 sm:flex-none"
            variant="outline"
            disabled={!isDirty || saving}
            onClick={discardSettings}
          >
            {t("common-discard")}
          </Button>
          <Button
            className="flex-1 max-sm:min-h-10 sm:flex-none"
            disabled={!isDirty || saving}
            onClick={() => void persistSettings()}
          >
            <PendingLabel pending={saving} label={t("settings-save-changes")} pendingLabel={t("common-saving")} />
          </Button>
        </div>}
      </PageHeaderRow>

      {settingsLoadError && (
        <ErrorAlert descriptionClassName="break-words">
            {tr("msg-settings-could-not-be-loaded-so-no-configuration-change")}
            {settingsLoadError}
          </ErrorAlert>
      )}

      {configIssues.issues.length > 0 && (
        <FeedbackAlert tone="warning" descriptionClassName="space-y-2">
          <p className="font-medium">{t("config-issues-title")}</p>
          <p>{t("config-issues-description", { path: configIssues.path })}</p>
          <ul className="list-disc space-y-1 pl-5">
            {configIssues.issues.map((issue, index) => <li key={index}>
              <code className="break-all">{configIssueLine(issue)}</code> — {configIssueText(issue)}
            </li>)}
          </ul>
        </FeedbackAlert>
      )}

      <SectionSwitcher
        value={activeTab}
        onSwitch={(value) => {
          setActiveTab(value);
          setSearchParams(value === "appearance" ? {} : { tab: value });
        }}
        label={t("settings-title")}
        className="w-full"
        listClassName="max-sm:w-full max-sm:[&>[role=tab]]:min-h-9"
        sections={[
          { value: "appearance", label: t("settings-tab-appearance") },
          { value: "record", label: t("settings-tab-record") },
          { value: "connection", label: t("settings-tab-connection") },
          { value: "language", label: t("settings-tab-language") },
          { value: "account", label: t("settings-tab-account") },
          { value: "security", label: t("nav-security") },
          { value: "accounting", label: t("modules-accounting") },
          { value: "ai", label: t("ai-helper-title") },
        ]}
      >

        <TabsContent value="accounting" forceMount hidden={activeTab !== "accounting"} className="space-y-4"><AccountingTransferSettings /></TabsContent>
        <TabsContent value="ai" forceMount hidden={activeTab !== "ai"} className="space-y-4"><AiHelperSettingsTab /></TabsContent>

        <TabsContent value="appearance" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">{tr("gui-theme")}<Hint id="gui-select-a-theme-to-preview-it-immediately-it-is-only-per" /></CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Toolbar className="items-center">
                <ToolbarField grow>
                  <Input
                    placeholder={tr("gui-search-themes")}
                    value={themeSearch}
                    onChange={(event) => {
                      setThemeSearch(event.target.value);
                      if (event.target.value.trim()) setShowAllThemes(true);
                    }}
                  />
                </ToolbarField>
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
              </Toolbar>
              {themeChanged && (
                <FeedbackAlert tone="info">
                    {tr("gui-previewing")}
                    <span className="font-medium">{draft.theme}</span>
                    {tr("gui-save-changes-to-keep-it-or-discard-to-return-to")}
                    <span className="font-medium">{saved.theme}</span>
                    .
                  </FeedbackAlert>
              )}
              <div className="layout-previews gap-3 p-1">
                {filteredCurated.map((theme) => (
                  <ThemePreviewCard
                    key={theme.id}
                    id={theme.id}
                    label={theme.label}
                    blurb={theme.blurb}
                    selected={saved.theme === theme.id}
                    active={draft.theme === theme.id}
                    onSelect={() => previewTheme(theme.id)}
                  />
                ))}
              </div>
              {filteredCurated.length === 0 && (
                <p className={uiText.help}>
                  {tr("msg-no-featured-themes-match")}
                  {themeSearch}
                  ”.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" size="sm" className="max-sm:h-auto max-sm:min-h-9 max-sm:whitespace-normal" onClick={() => setShowAllThemes((current) => !current)}>
                  {showAllThemes ? tr("msg-hide-all-themes") : tr("dynamic-show-all-themes-length", { length: extraThemes.length })}
                </Button>
                <Hint id="gui-additional-themes-from-your-local-theme-directory" />
              </div>
              {showAllThemes && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {tr("gui-all-themes")}
                  </div>
                  <div className="layout-options max-h-[20rem] gap-2 p-1">
                    {filteredExtra.map((id) => (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        key={id}
                        onClick={() => previewTheme(id)}
                        className={`h-auto justify-start px-2 py-1.5 font-mono ${saved.theme === id ? "border-ring" : ""} ${draft.theme === id ? "bg-accent ring-1 ring-ring" : ""}`}
                        title={tr("theme-preview", { theme: id })}
                      >
                        {id}
                      </Button>
                    ))}
                    {filteredExtra.length === 0 && (
                      <span className="w-full text-xs text-muted-foreground">
                        {tr("gui-no-themes-match")}
                      </span>
                    )}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted p-3">
                <div
                  className="h-10 flex-1 rounded"
                  style={{ background: "var(--background)", border: "1px solid var(--border)" }}
                />
                <div className="h-10 flex-1 rounded" style={{ background: "var(--primary)" }} />
                <div className="h-10 flex-1 rounded" style={{ background: "var(--muted)" }} />
                <span className={`${uiText.hint} max-sm:basis-full`}>{tr("gui-live-preview")}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">{tr("gui-typography")}<Hint id="gui-choose-how-text-is-displayed-throughout-the-application" /></CardTitle>
            </CardHeader>
            <CardContent className="max-w-md space-y-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">{tr("keybindings-preset")}<Hint id="keybindings-preset-help" /></Label>
                <Select value={keybindings?.preset ?? "vscode"} disabled={!loaded || presetSaving} onValueChange={(value) => {
                  setPresetSaving(true);
                  void diagnosticsApi.saveSettings({ "editor.keybinding_mode": value as KeybindingsSettings["preset"] })
                    .catch((error: unknown) => showErrorDialog(translateError(error), tr("msg-settings-were-not-saved")))
                    .finally(() => setPresetSaving(false));
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{["default", "vim", "helix", "emacs", "vscode"].map((preset) => <SelectItem key={preset} value={preset}>{preset === "default" ? tr("gui-default") : preset}</SelectItem>)}</SelectContent>
                </Select>
                {!!keybindings && keybindings.issues.length + keybindings.conflicts.length > 0 && <p className="text-xs text-warning-text" role="status"><Link className="underline" to="/diagnostics/keybindings">{tr("keybindings-diagnostics-link", { count: keybindings.issues.length + keybindings.conflicts.length })}</Link></p>}
              </div>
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
              <div className="space-y-2">
                <Label htmlFor="record-size">{tr("gui-record-size")}</Label>
                <Select
                  value={String(draft.recordSize)}
                  onValueChange={(value) => updateDraft({ recordSize: Number(value) })}
                >
                  <SelectTrigger id="record-size" className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {/* config.toml takes any whole percent, so one set by hand is listed too. */}
                    {[...new Set([...RECORD_SIZES, draft.recordSize])].sort((a, b) => a - b).map((percent) => (
                      <SelectItem key={percent} value={String(percent)}>{tr("gui-record-size-percent", { percent })}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className={uiText.hint}>{tr("gui-record-size-help")}</p>
              </div>
            </CardContent>
          </Card>

          <CursorZoomSettingsCard
            magnifierZoom={draft.magnifierZoom}
            magnifierFollowCursor={draft.magnifierFollowCursor}
            onMagnifierZoomChange={(magnifierZoom) => updateDraft({ magnifierZoom })}
            onMagnifierFollowCursorChange={(magnifierFollowCursor) => updateDraft({ magnifierFollowCursor })}
          />

          <Card>
            <CardHeader>
              <CardTitle>{tr("gui-rendering")}</CardTitle>
            </CardHeader>
            <CardContent className="max-w-md">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{tr("gui-gpu-renderer")}</div>
                  <div className={uiText.hint}>{tr("gui-takes-effect-after-restart")}</div>
                </div>
                <Switch checked={draft.gpu} onCheckedChange={(gpu) => updateDraft({ gpu })} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="record" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">{tr("gui-record-navigation")}<Hint id="gui-choose-how-the-record-page-numbers-rows-these-settings-" /></CardTitle>
            </CardHeader>
            <CardContent className="max-w-lg space-y-5">
              {recordSettingsError && (
                <ErrorAlert descriptionClassName="break-words">{recordSettingsError}</ErrorAlert>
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
                    <p className={uiText.hint}>
                      {tr("gui-effective-mode")}
                      <span className="font-medium text-foreground">
                        {recordNavigationModeLabel(recordEffectiveMode)}
                      </span>
                      {tr("gui-reopen-the-record-page-to-use-the-updated-mode")}
                    </p>
                  </>
                ) : (
                  <p className={uiText.help}>
                    {tr("gui-select-a-table-first-then-return-here-to-set-its-overri")}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="connection" forceMount hidden={activeTab !== "connection"} className="space-y-4">
          <ConnectionsPage embedded />
        </TabsContent>

        <TabsContent value="language" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">{t("settings-tab-language")}<Hint id="settings-language-description" /></CardTitle>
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
                  <SelectItem value="hu">{tr("gui-magyar")}</SelectItem>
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
                className="max-sm:min-h-11 max-sm:w-full"
                onClick={() => void signOut(() => nav("/login", { replace: true }))}
              >
                {t("nav-sign-out")}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="security" forceMount hidden={activeTab !== "security"} className="space-y-4">
          <SectionSwitcher
            value={securityTab}
            onSwitch={(section) => setSearchParams({ tab: "security", section })}
            label={t("nav-security")}
            listClassName="max-sm:w-full max-sm:[&>[role=tab]]:min-h-9"
            sections={[
              { value: "rules", label: t("ui-message-4a5a4b5690c9") },
              { value: "devices", label: t("settings-security-devices") },
              { value: "authenticator", label: t("settings-security-authenticator") },
              { value: "password", label: t("nav-password") },
              { value: "ssh", label: t("settings-security-ssh") },
            ]}
          >
            <TabsContent value="rules" forceMount hidden={securityTab !== "rules"}><SecurityPolicyPanel /></TabsContent>
            <TabsContent value="devices" forceMount hidden={securityTab !== "devices"}>
              <DevicesPanel />
            </TabsContent>
            <TabsContent value="authenticator" forceMount hidden={securityTab !== "authenticator"}>
              <AuthenticatorPanel />
            </TabsContent>
            <TabsContent value="password" forceMount hidden={securityTab !== "password"}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-1.5">{t("settings-change-password")}<Hint id="settings-change-password-description" /></CardTitle>
                </CardHeader>
                <CardContent className="max-w-md space-y-3">
                  <form onSubmit={submitPassword} className="space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5"><Label htmlFor="settings-current-password">{t("field-current-password")}</Label><Hint id="ui-message-fd84ee69c266" /></div>
                      <Input
                        id="settings-current-password"
                        type="password"
                        autoComplete="current-password"
                        value={pwCurrent}
                        onChange={(event) => setPwCurrent(event.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="settings-new-password">{t("field-new-password")}</Label>
                      <Input id="settings-new-password" type="password" autoComplete="new-password" value={pwNext} onChange={(event) => setPwNext(event.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="settings-confirm-password">{t("field-confirm-new-password")}</Label>
                      <Input
                        id="settings-confirm-password"
                        type="password"
                        autoComplete="new-password"
                        value={pwConfirm}
                        onChange={(event) => setPwConfirm(event.target.value)}
                      />
                    </div>
                    <Button type="submit" className="max-sm:min-h-11 max-sm:w-full" disabled={pwBusy}>
                      <PendingLabel pending={pwBusy} label={t("settings-change-password")} pendingLabel={t("common-saving")} />
                    </Button>
                  </form>
                  <div className="min-h-14 space-y-3">
                    {pwError && <ErrorAlert descriptionClassName="break-words">{pwError}</ErrorAlert>}
                    {pwOk && <FeedbackAlert tone="success">{pwOk}</FeedbackAlert>}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="ssh" forceMount hidden={securityTab !== "ssh"}>
              <SshKeysPanel />
            </TabsContent>
          </SectionSwitcher>
        </TabsContent>
      </SectionSwitcher>
    </PageLayout>
  );
}
