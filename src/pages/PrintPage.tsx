import { useState } from "react";
import { api } from "@/api/tauri";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { open, save } from "@tauri-apps/plugin-dialog";
import { writeTextFile, readTextFile } from "@tauri-apps/plugin-fs";

export default function PrintPage() {
  const [templatePath, setTemplatePath] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  async function pickTemplate() {
    const p = await open({ filters: [{ name: "Typst", extensions: ["typ"] }] });
    if (typeof p === "string") setTemplatePath(p);
  }
  async function pickOutput() {
    const p = await save({ defaultPath: "output.pdf" });
    if (typeof p === "string") setOutputPath(p);
  }
  async function render() {
    if (!templatePath) { setError("Choose a template"); return; }
    try { const t = await api.renderTemplate(templatePath); setPreview(t.slice(0, 8000)); setError(""); } catch(e:any){ setError(String(e)); }
  }
  async function doExport() {
    if (!outputPath) { setError("Choose an output path"); return; }
    try { await writeTextFile(outputPath, preview); setError(""); } catch(e:any){ setError(String(e)); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Print</h1>
        <p className="text-sm text-muted-foreground">Text-template preview and export with current, linked and related context.</p>
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <Card>
        <CardHeader><CardTitle>Template</CardTitle><CardDescription>Typst template rendering</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input value={templatePath} onChange={(e)=>setTemplatePath(e.target.value)} placeholder="Template path…" className="flex-1" />
            <Button variant="outline" onClick={pickTemplate}>Browse…</Button>
          </div>
          <div className="flex gap-2">
            <Input value={outputPath} onChange={(e)=>setOutputPath(e.target.value)} placeholder="Output path…" className="flex-1" />
            <Button variant="outline" onClick={pickOutput}>Choose…</Button>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={render}>Render preview</Button>
            <Button onClick={doExport}>Export output</Button>
          </div>
          <Textarea value={preview} onChange={(e)=>setPreview(e.target.value)} placeholder="Preview will appear here…" className="min-h-[320px] font-mono text-xs" />
        </CardContent>
      </Card>
    </div>
  );
}
