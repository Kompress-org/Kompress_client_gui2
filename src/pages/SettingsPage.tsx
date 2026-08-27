import { useEffect, useMemo, useState } from "react";
import { api } from "@/api/tauri";
import { useAuth, useConnection } from "@/stores/app";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useUi } from "@/stores/app";
import { applyTheme, themeFor } from "@/lib/theme";
import { CURATED_THEMES } from "@/lib/themeCatalog";
import { ThemePreviewCard } from "@/components/ThemePreviewCard";

const settingsTabClassName =
  "px-4 data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground dark:data-[state=active]:border-primary dark:data-[state=active]:bg-primary dark:data-[state=active]:text-primary-foreground";

export default function SettingsPage() {
  const auth = useAuth();
  const conn = useConnection();
  const ui = useUi();
  const [themes, setThemes] = useState<string[]>([]);
  const [theme, setTheme] = useState("ayu_dark");
  const [savedTheme, setSavedTheme] = useState("ayu_dark");
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const [themeSearch, setThemeSearch] = useState("");
  const [showAllThemes, setShowAllThemes] = useState(false);
  const [language, setLanguage] = useState("en");
  const [fontFamily, setFontFamily] = useState("");
  const [fontSize, setFontSize] = useState(14);
  const [endpoint, setEndpoint] = useState(conn.endpoint);
  const [gpu, setGpu] = useState(true);
  const [status, setStatus] = useState("");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNext, setPwNext] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwOk, setPwOk] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    api.listThemes().then(setThemes).catch(() => setThemes(["ayu_dark", "ayu_light", "catppuccin_mocha"]));
    api.getSettings().then((s: any) => {
      const raw = s?.raw ?? "";
      const themeFromRaw = raw.match?.(/theme\s*=\s*"([^"]+)"/)?.[1];
      const langFromRaw = raw.match?.(/language\s*=\s*"([^"]+)"/)?.[1];
      const t = s?.theme ?? themeFromRaw;
      const l = s?.language ?? langFromRaw;
      if (t) { setTheme(t); setSavedTheme(t); }
      if (l) setLanguage(l);
      if (s?.gui?.font_family) setFontFamily(s.gui.font_family);
      if (s?.gui?.font_size) setFontSize(Number(s.gui.font_size));
      if (typeof s?.gui?.gpu_renderer === "boolean") setGpu(s.gui.gpu_renderer);
    }).catch(() => {});
    api.getEndpoint().then(setEndpoint).catch(() => {});
  }, []);

  const displayedTheme = previewTheme ?? theme;
  const curatedIds = useMemo(() => new Set(CURATED_THEMES.map((t) => t.id)), []);
  const extraThemes = useMemo(() => themes.filter((t) => !curatedIds.has(t)), [themes, curatedIds]);
  const filteredCurated = useMemo(() => {
    const q = themeSearch.trim().toLowerCase();
    if (!q) return CURATED_THEMES;
    return CURATED_THEMES.filter((t) => t.id.toLowerCase().includes(q) || t.label.toLowerCase().includes(q));
  }, [themeSearch]);
  const filteredExtra = useMemo(() => {
    const q = themeSearch.trim().toLowerCase();
    if (!q) return extraThemes;
    return extraThemes.filter((t) => t.toLowerCase().includes(q));
  }, [themeSearch, extraThemes]);

  function preview(next: string) {
    setPreviewTheme(next);
    applyTheme(themeFor(next));
    const n = next.toLowerCase();
    const dark = n.includes("dark") || n.includes("mocha") || n.includes("night") || n.includes("tokyo") || n.includes("nord") || n.includes("gruvbox_dark");
    document.documentElement.classList.toggle("dark", dark);
  }

  function commitTheme(next: string) {
    setTheme(next);
    setSavedTheme(next);
    setPreviewTheme(null);
    save("colors", "theme", next);
  }

  function cancelPreview() {
    const revert = savedTheme;
    setPreviewTheme(null);
    applyTheme(themeFor(revert));
    const n = revert.toLowerCase();
    const dark = n.includes("dark") || n.includes("mocha") || n.includes("night") || n.includes("tokyo") || n.includes("nord") || n.includes("gruvbox_dark");
    document.documentElement.classList.toggle("dark", dark);
  }

  async function save(section: string, key: string, value: string | number | boolean) {
    if (section === "colors" && key === "theme") {
      try { localStorage.setItem("app:theme", String(value)); } catch {}
      applyTheme(themeFor(String(value)));
      const n = String(value).toLowerCase();
      const dark = n.includes("dark") || n.includes("mocha") || n.includes("night") || n.includes("tokyo") || n.includes("nord") || n.includes("gruvbox_dark");
      document.documentElement.classList.toggle("dark", dark);
    }
    try {
      api.saveSettings({ [`${section}.${key}`]: value }).catch((e: any) => setStatus(String(e?.message ?? e)));
      setStatus(`Saved ${section}.${key} = ${String(value)}`);
      ui.setStatus(`Saved ${section}.${key}`);
    } catch (e: any) { setStatus(String(e?.message ?? e)); }
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pwCurrent.trim()) { setPwError("Current password is required"); return; }
    if (pwNext.length < 8) { setPwError("New password must be at least 8 characters"); return; }
    if (pwNext !== pwConfirm) { setPwError("Passwords do not match"); return; }
    if (pwNext === pwCurrent) { setPwError("New password must differ from the current password"); return; }
    setPwBusy(true); setPwError(""); setPwOk("");
    try { await api.changePassword(pwCurrent, pwNext, pwConfirm); setPwOk("Password changed"); setPwCurrent(""); setPwNext(""); setPwConfirm(""); } catch (err: any) { setPwError(String(err?.message ?? err)); } finally { setPwBusy(false); }
  }

  const hasPreview = previewTheme !== null && previewTheme !== savedTheme;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Appearance, connection, and account preferences. Stored in the same config file as the Slint client.</p>
      </div>

      {status && <Alert><AlertDescription>{status}</AlertDescription></Alert>}

      <Tabs defaultValue="appearance" className="w-full">
        <TabsList className="gap-1 border border-border bg-muted/70">
          <TabsTrigger value="appearance" className={settingsTabClassName}>Appearance</TabsTrigger>
          <TabsTrigger value="connection" className={settingsTabClassName}>Connection</TabsTrigger>
          <TabsTrigger value="language" className={settingsTabClassName}>Language</TabsTrigger>
          <TabsTrigger value="account" className={settingsTabClassName}>Account</TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Theme</CardTitle>
              <CardDescription>Like T3 Chat: pick a vibe, preview instantly, save only when you like it. Revert or Discard brings you back.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2 items-center">
                <Input placeholder="Search themes…" value={themeSearch} onChange={(e) => setThemeSearch(e.target.value)} className="max-w-xs" />
                <span className="text-xs text-muted-foreground">Showing {filteredCurated.length} featured{showAllThemes ? ` + ${filteredExtra.length} more` : ""} · saved: <span className="font-medium text-foreground">{savedTheme}</span>{hasPreview && <span> · preview: <span className="font-medium text-primary">{previewTheme}</span></span>}</span>
                <div className="ml-auto flex gap-2">
                  <Button variant="outline" size="sm" disabled={!hasPreview} onClick={cancelPreview}>Discard preview</Button>
                  <Button size="sm" disabled={!hasPreview || !previewTheme} onClick={() => previewTheme && commitTheme(previewTheme)}>Save preview</Button>
                </div>
              </div>

              {hasPreview && (
                <Alert>
                  <AlertDescription>Previewing <span className="font-medium">{previewTheme}</span> — not saved yet. Click <span className="font-medium">Save preview</span> to keep it, or <span className="font-medium">Discard</span> to revert to <span className="font-medium">{savedTheme}</span>. Reload also reverts.</AlertDescription>
                </Alert>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {filteredCurated.map((t) => (
                  <ThemePreviewCard
                    key={t.id}
                    id={t.id}
                    label={t.label}
                    blurb={t.blurb}
                    swatches={t.swatches}
                    selected={savedTheme === t.id}
                    active={displayedTheme === t.id}
                    onSelect={() => {
                      if (previewTheme === t.id) commitTheme(t.id);
                      else preview(t.id);
                    }}
                  />
                ))}
              </div>
              {filteredCurated.length === 0 && <p className="text-sm text-muted-foreground">No featured themes match “{themeSearch}”.</p>}

              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowAllThemes((v) => !v)}>
                  {showAllThemes ? "Hide all themes" : `Show all themes (${extraThemes.length})`}
                </Button>
                <span className="text-xs text-muted-foreground">Helix themes from XDG_CONFIG_HOME included — searchable, not dumped as a 100-item dropdown.</span>
              </div>

              {showAllThemes && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">All themes — click to preview, click again to save</div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 max-h-[320px] overflow-auto p-1">
                    {filteredExtra.map((id) => (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        key={id}
                        onClick={() => (previewTheme === id ? commitTheme(id) : preview(id))}
                        className={`h-auto justify-start px-2 py-1.5 font-mono truncate ${savedTheme === id ? "border-primary ring-1 ring-primary" : ""} ${displayedTheme === id && savedTheme !== id ? "bg-accent" : ""}`}
                        title={`Preview ${id} — click again to save`}
                      >
                        {id}
                      </Button>
                    ))}
                    {filteredExtra.length === 0 && <span className="text-xs text-muted-foreground col-span-full">No themes match.</span>}
                  </div>
                </div>
              )}

              <div className="rounded-lg border bg-muted/20 p-3 flex items-center gap-3">
                <div className="h-10 flex-1 rounded" style={{ background: "var(--background)", border: "1px solid var(--border)" }} />
                <div className="h-10 flex-1 rounded" style={{ background: "var(--primary)" }} />
                <div className="h-10 flex-1 rounded" style={{ background: "var(--muted)" }} />
                <span className="text-xs text-muted-foreground">Live preview — background · primary · muted</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Typography</CardTitle><CardDescription>Font choices are local-only and never block saving the theme.</CardDescription></CardHeader>
            <CardContent className="space-y-4 max-w-md">
              <div className="space-y-2">
                <Label>Font family</Label>
                <Select value={fontFamily || "default"} onValueChange={(v) => { const f = v==="default"?"":v; setFontFamily(f); save("gui","font_family",f); }}>
                  <SelectTrigger><SelectValue placeholder="Default" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Default</SelectItem>
                    <SelectItem value="sans-serif">Sans-serif</SelectItem>
                    <SelectItem value="serif">Serif</SelectItem>
                    <SelectItem value="monospace">Monospace</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Font size: {fontSize}px</Label>
                <Input type="range" min={10} max={24} value={fontSize} onChange={(e) => { const n=Number(e.target.value); setFontSize(n); }} onMouseUp={() => save("gui","font_size",fontSize)} />
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div><div className="text-sm font-medium">GPU renderer</div><div className="text-xs text-muted-foreground">Requires restart</div></div>
                <Switch checked={gpu} onCheckedChange={(v) => { setGpu(v); save("gui","gpu_renderer",v); }} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="connection" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Backend connection</CardTitle><CardDescription>gRPC endpoint for the komp_ac server.</CardDescription></CardHeader>
            <CardContent className="space-y-3 max-w-lg">
              <div className="space-y-2">
                <Label>gRPC endpoint</Label>
                <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="http://[::1]:50051" />
              </div>
              <div className="flex gap-2">
                <Button onClick={async () => {
                  try { await api.setEndpoint(endpoint); conn.setEndpoint(endpoint); const s=await api.testConnection(endpoint); conn.setStatus("ready"); setStatus(`Connected: ${s}`);} catch(e:any){ conn.setStatus("error",String(e)); setStatus(String(e)); }
                }}>Save & test</Button>
                <Button variant="outline" onClick={async () => { try{ const s=await api.testConnection(endpoint); conn.setStatus("ready"); setStatus(`Ready: ${s}`);} catch(e:any){ setStatus(String(e)); }}}>Test</Button>
              </div>
              <div className="text-xs text-muted-foreground">Status: <span className={conn.status==="ready"?"text-emerald-600":"text-amber-600"}>{conn.status}</span> {conn.error}</div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="language" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Language</CardTitle><CardDescription>Persisted locale for shell labels.</CardDescription></CardHeader>
            <CardContent className="space-y-3 max-w-md">
              <Select value={language} onValueChange={(v) => { setLanguage(v); save("i18n","language",v); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="en">English</SelectItem><SelectItem value="sk">Slovenčina</SelectItem><SelectItem value="cs">Čeština</SelectItem></SelectContent>
              </Select>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="account" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Account</CardTitle><CardDescription>Signed in as <span className="font-medium">{auth.username}</span> · {auth.role}</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <Button variant="destructive" onClick={async () => { await api.logout(); auth.setAuthenticated(false); window.location.hash="#/login"; }}>Sign out</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Change password</CardTitle><CardDescription>Requires current password confirmation.</CardDescription></CardHeader>
            <CardContent className="space-y-3 max-w-md">
              {pwError && <Alert variant="destructive"><AlertDescription>{pwError}</AlertDescription></Alert>}
              {pwOk && <Alert><AlertDescription>{pwOk}</AlertDescription></Alert>}
              <form onSubmit={submitPassword} className="space-y-3">
                <div className="space-y-2"><Label>Current password</Label><Input type="password" value={pwCurrent} onChange={(e)=>setPwCurrent(e.target.value)} /></div>
                <div className="space-y-2"><Label>New password</Label><Input type="password" value={pwNext} onChange={(e)=>setPwNext(e.target.value)} /></div>
                <div className="space-y-2"><Label>Confirm new password</Label><Input type="password" value={pwConfirm} onChange={(e)=>setPwConfirm(e.target.value)} /></div>
                <Button type="submit" disabled={pwBusy}>{pwBusy?"Saving…":"Change password"}</Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
