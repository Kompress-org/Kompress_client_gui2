import { useEffect, useState } from "react";
import { Camera, Save } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { SteelEditor, type SteelEditorProps } from "@/scripts/components/SteelEditor";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { requestConfirm } from "@/shared/utils/confirmService";
import { useWorkspace } from "@/workspace/store";

type Props = { profile: string; table: string; columns: SteelEditorProps["columns"]; disabled: boolean };
type Hook = { revision: string; script: string };

export function VersionHookEditor({ profile, table, columns, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [hook, setHook] = useState<Hook>();
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = hook && draft !== hook.script;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError("");
    setHook(undefined);
    void invoke<Hook>("get_version_hook", { profile, table }).then(
      (value) => { if (!cancelled) { setHook(value); setDraft(value.script); } },
      (reason) => { if (!cancelled) setError(translateError(reason)); },
    );
    return () => { cancelled = true; };
  }, [open, profile, table]);

  async function close() {
    if (saving) return;
    if (dirty && !await requestConfirm({
      title: tr("gui-discard-unsaved-changes"),
      description: tr("interaction-discard-detail", { table }),
      destructive: true,
    })) return;
    setOpen(false);
  }

  async function save() {
    if (saving || !hook || !dirty || disabled) return;
    setSaving(true);
    setError("");
    try {
      await invoke<Hook>("set_version_hook", { profile, table, revision: hook.revision, script: draft });
      useWorkspace.getState().bumpRecordDataRevision();
      setOpen(false);
    } catch (reason) {
      setError(translateError(reason));
    } finally {
      setSaving(false);
    }
  }

  const field = columns.find((col) => col.type === "text")?.name ?? "Stav";
  const label = JSON.stringify(tr("version-example"));
  return (
    <>
      <Button type="button" disabled={disabled} variant="outline" onClick={() => setOpen(true)}>
        <Camera />{tr("version-hook")}
      </Button>
      <Dialog open={open} onOpenChange={(value) => { if (!value) void close(); }}>
        <DialogContent className="sm:max-w-3xl" showCloseButton={!saving}>
          <DialogHeader>
            <DialogTitle>{tr("version-hook")} · {profile}.{table}</DialogTitle>
            <DialogDescription>{tr("version-hook-help")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1 rounded-md bg-muted p-3 text-xs">
            <code className="whitespace-pre-wrap">(create-version)</code>
            <code className="whitespace-pre-wrap">(create-version {label})</code>
            <code className="whitespace-pre-wrap">(when (changed-to? {JSON.stringify(field)} "k") (create-version {label}))</code>
          </div>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          {hook ? <SteelEditor value={draft} onChange={setDraft} columns={columns} compact currentTable={table}
            disabled={saving} label={tr("version-hook")} /> : !error && <p>{tr("common-loading")}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" disabled={saving} variant="outline" onClick={() => void close()}>{tr("common-cancel")}</Button>
            <Button type="button" disabled={saving || !dirty || disabled} onClick={() => void save()}><Save />{tr("common-save")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
