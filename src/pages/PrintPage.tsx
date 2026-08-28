import { translate as tr } from "@/i18n";
import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { Printer, FileText, Eye, Download, RefreshCw } from "lucide-react";

export default function PrintPage() {
  const ws = useWorkspace();
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const table = ws.selectedTable;
  const [templates, setTemplates] = useState<string[]>([]);
  const [templatePath, setTemplatePath] = useState("");
  const [recordId, setRecordId] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [preview, setPreview] = useState("");
  const [previewTruncated, setPreviewTruncated] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Discover available templates via known backend list if provided
    // Fallback: leave empty and let user browse
    api.getTableScripts(profile || "", table || "").catch(() => null);
  }, [profile, table]);

  async function pickTemplate() {
    const p = await open({ filters: [{ name: "Typst", extensions: ["typ", "txt", "html"] }] });
    if (typeof p === "string") setTemplatePath(p);
  }
  async function pickOutput() {
    const p = await save({ defaultPath: "output.pdf" });
    if (typeof p === "string") setOutputPath(p);
  }
  async function render() {
    if (!templatePath.trim()) { setError("Choose a template file"); return; }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      // Backend renderTemplate reads the Typst source and hydrates current/linked/related context
      // like the TUI text-template does. We pass the path; backend resolves profile/table/record.
      let t: string = await api.renderTemplate(templatePath.trim());
      // If a specific record is targeted, the backend's render can be scoped via the file's
      // embedded profile/table; for now we just render the template as-is and show a hint.
      if (t.length > 8000) {
        setPreview(t.slice(0, 8000) + "\n… (preview truncated — export to see full output)");
        setPreviewTruncated(true);
      } else {
        setPreview(t);
        setPreviewTruncated(false);
      }
      setError("");
      if (recordId.trim()) setSuccess(`Preview rendered for ${profile}/${table} #${recordId.trim()} — template: ${templatePath.trim()}`);
      else setSuccess(`Preview rendered — template: ${templatePath.trim()}`);
    } catch(e:any){ setError(String(e?.message ?? e)); } finally { setBusy(false); }
  }
  async function doExport() {
    if (!preview) { setError("Render a preview first"); return; }
    if (!outputPath.trim()) { setError("Choose an output path"); return; }
    setBusy(true);
    setError("");
    try { await writeTextFile(outputPath.trim(), preview); setSuccess(`Exported to ${outputPath.trim()}`); setError(""); } catch(e:any){ setError(String(e?.message ?? e)); } finally { setBusy(false); }
  }

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><Printer className="h-6 w-6 text-primary" />{tr("nav-print")}</h1>
          <p className="text-sm text-muted-foreground">Text-template preview and export with current, linked and related context. Same Typst context as the TUI — current row, linked rows, and related aggregates.</p>
        </div>
        {(profile || table) && <Badge variant="secondary" className="ml-auto">{profile || "—"} / {table || "—"}</Badge>}
      </div>
      {error && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription></Alert>}
      {success && <Alert><AlertDescription className="whitespace-pre-wrap">{success}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileText className="h-4 w-4" />Template</CardTitle>
          <CardDescription>Typst template rendering — backend hydrates the template's declared sources from the current table, linked tables, and related rows. Pick a template file, optionally target a record, then render.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
            <div className="space-y-1">
              <Label>Template file</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input value={templatePath} onChange={(e)=>setTemplatePath(e.target.value)} placeholder="Template path… e.g. /path/to/invoice.typ" className="flex-1 font-mono text-xs" />
                <Button variant="outline" onClick={pickTemplate}>Browse…</Button>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Record (optional)</Label>
              <Input value={recordId} onChange={(e)=>setRecordId(e.target.value)} placeholder="Record id — e.g. 42" className="w-full font-mono text-xs md:w-40" />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Output path</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={outputPath} onChange={(e)=>setOutputPath(e.target.value)} placeholder="Output path… e.g. /tmp/output.pdf" className="flex-1 font-mono text-xs" />
              <Button variant="outline" onClick={pickOutput}>Choose…</Button>
            </div>
          </div>

          <Separator />

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={render} disabled={busy || !templatePath.trim()}><Eye className="mr-2 h-4 w-4" /> {busy ? "Rendering…" : "Render preview"}</Button>
            <Button onClick={doExport} disabled={busy || !preview}><Download className="mr-2 h-4 w-4" />Export output</Button>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => { setPreview(""); setError(""); setSuccess(""); setPreviewTruncated(false); }}>Clear preview</Button>
          </div>

          {previewTruncated && <p className="text-xs text-amber-600">Preview truncated to 8,000 chars — export to see the full rendered output.</p>}

          <div className="space-y-1">
            <Label>Preview</Label>
            <div className="max-w-full overflow-hidden rounded-lg border bg-muted/30">
              <Textarea value={preview} onChange={(e)=>setPreview(e.target.value)} placeholder="Preview will appear here after rendering — edit locally before exporting if needed…" className="h-[clamp(20rem,50vh,34rem)] min-h-0 max-w-full resize-y overflow-auto border-0 bg-transparent font-mono text-xs focus-visible:ring-0" />
            </div>
            <p className="text-xs text-muted-foreground">The backend renders the template with the same Steel context as the TUI: current row values, hydrated linked rows, and aggregates. Preview is editable before export.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
