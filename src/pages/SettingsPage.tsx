import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useAuth, useConnection } from "@/stores/app";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useUi } from "@/stores/app";

export default function SettingsPage() {
  const auth = useAuth();
  const conn = useConnection();
  const ui = useUi();
  const [themes, setThemes] = useState<string[]>([]);
  const [theme, setTheme] = useState("ayu_dark");
  const [language, setLanguage] = useState("en");
  const [iconStyle, setIconStyle] = useState("symbols");
  const [fontFamily, setFontFamily] = useState("");
  const [fontSize, setFontSize] = useState(14);
  const [endpoint, setEndpoint] = useState(conn.endpoint);
  const [gpu, setGpu] = useState(true);
  const [status, setStatus] = useState("");

  useEffect(() => {
    api.listThemes().then(setThemes).catch(() => setThemes(["ayu_dark","ayu_light","catppuccin_mocha"]));
    api.getSettings().then((s: any) => {
      const raw = s?.raw ?? "";
      const themeFromRaw = raw.match?.(/theme\s*=\s*"([^"]+)"/)?.[1];
      const langFromRaw = raw.match?.(/language\s*=\s*"([^"]+)"/)?.[1];
      const t = s?.theme ?? themeFromRaw;
      const l = s?.language ?? langFromRaw;
      if (t) setTheme(t);
      if (l) setLanguage(l);
      if (s?.gui?.font_family) setFontFamily(s.gui.font_family);
      if (s?.gui?.font_size) setFontSize(Number(s.gui.font_size));
      if (s?.gui?.icon_style) setIconStyle(s.gui.icon_style);
      if (typeof s?.gui?.gpu_renderer === "boolean") setGpu(s.gui.gpu_renderer);
    }).catch(() => {});
    api.getEndpoint().then(setEndpoint).catch(() => {});
  }, []);

  async function save(section: string, key: string, value: string | number | boolean) {
    try {
      await api.saveSettings({ [`${section}.${key}`]: value });
      setStatus(`Saved ${section}.${key} = ${String(value)}`);
      ui.setStatus(`Saved ${section}.${key}`);
      if (section === "colors" && key === "theme") {
        const { applyTheme, themeFor } = await import("@/lib/theme");
        applyTheme(themeFor(String(value)));
        const dark = String(value).toLowerCase().includes("dark") || String(value).toLowerCase().includes("mocha") || String(value).toLowerCase().includes("night");
        document.documentElement.classList.toggle("dark", dark);
      }
    } catch (e: any) { setStatus(String(e?.message ?? e)); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Appearance, connection, and account preferences. Stored in the same config file as the Slint client.</p>
      </div>

      {status && <Alert><AlertDescription>{status}</AlertDescription></Alert>}

      <Tabs defaultValue="appearance" className="w-full">
        <TabsList>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="connection">Connection</TabsTrigger>
          <TabsTrigger value="icons">Icons</TabsTrigger>
          <TabsTrigger value="language">Language</TabsTrigger>
          <TabsTrigger value="account">Account</TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Theme</CardTitle><CardDescription>Projected from the client ThemeManager. Missing roles fall back to immutable defaults.</CardDescription></CardHeader>
            <CardContent className="space-y-4 max-w-md">
              <div className="space-y-2">
                <Label>Theme</Label>
                <Select value={theme} onValueChange={(v) => { setTheme(v); save("colors","theme",v); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{themes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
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

        <TabsContent value="icons" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Icons</CardTitle><CardDescription>Lucide icons via shadcn. Port of the Slint icon contract.</CardDescription></CardHeader>
            <CardContent className="space-y-3 max-w-md">
              <div className="space-y-2">
                <Label>Icon style</Label>
                <Select value={iconStyle} onValueChange={(v) => { setIconStyle(v); save("gui","icon_style",v); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="symbols">Symbols</SelectItem><SelectItem value="letters">Letters</SelectItem></SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">Preview uses real Lucide SVGs bundled via Tailwind. Letters mode is a fallback.</p>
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
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => window.location.hash = "#/change-password"}>Change password</Button>
                <Button variant="destructive" onClick={async () => { await api.logout(); auth.setAuthenticated(false); window.location.hash="#/login"; }}>Sign out</Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
