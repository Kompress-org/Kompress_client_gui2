import { useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { embeddedFiles, type EmbeddedFile } from "./files";

/** The files inside one received invoice. */
export function ReceivedFiles({ xml }: { xml: string }) {
  const files = useMemo(() => embeddedFiles(xml), [xml]);
  const [error, setError] = useState("");
  async function run(work: () => Promise<unknown>) {
    setError("");
    try { await work(); }
    catch (cause) { setError(translateError(cause)); }
  }
  async function saveFile({ name, content }: EmbeddedFile) {
    let bytes;
    try { bytes = Uint8Array.from(atob(content), char => char.charCodeAt(0)); }
    catch { return setError(tr("postman-file-unreadable")); }
    const path = await save({ defaultPath: name });
    if (path) await writeFile(path, bytes);
  }
  return <FileList files={files} error={error} save={file => run(() => saveFile(file))}
    open={file => run(() => invoke("einvoicing_open_file", { kind: file.extension, content: file.content }))} />;
}

export function FileList({ files, error, open, save }: {
  files: EmbeddedFile[]; error: string; open: (file: EmbeddedFile) => void; save: (file: EmbeddedFile) => void;
}) {
  if (!files.length && !error) return null;
  return <section className="grid min-w-0 gap-2 text-sm">
    <h3 className="font-medium">{tr("postman-files")}</h3>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {files.map((file, index) => <div key={index} className="flex min-w-0 flex-wrap items-center gap-2">
      <bdi className="min-w-0">{file.name}</bdi>
      {file.description && <bdi className="min-w-0 text-muted-foreground">{file.description}</bdi>}
      {file.extension && <Button size="sm" variant="outline" onClick={() => open(file)}>{tr("gui-open")}</Button>}
      <Button size="sm" variant="outline" onClick={() => save(file)}>{tr("common-save")}</Button>
    </div>)}
  </section>;
}
