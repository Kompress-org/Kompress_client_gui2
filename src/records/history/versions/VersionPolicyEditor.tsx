import { useEffect, useState } from "react";
import { Camera, Save } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { SteelEditor, type SteelEditorProps } from "@/scripts/components/SteelEditor";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Input } from "@/shared/ui/input";
import { Checkbox } from "@/shared/ui/checkbox";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { requestConfirm } from "@/shared/utils/confirmService";
import { useWorkspace } from "@/workspace/store";

type Props = { profile: string; table: string; columns: SteelEditorProps["columns"]; disabled: boolean };
type RecordVersionPolicy = { revision: string; manual: boolean; buttons: string[]; script: string };

export function VersionPolicyEditor({ profile, table, columns, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<RecordVersionPolicy>();
  const [draft, setDraft] = useState<RecordVersionPolicy>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = saved && draft && JSON.stringify(saved) !== JSON.stringify(draft);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError("");
    setSaved(undefined);
    void invoke<RecordVersionPolicy>("get_record_version_policy", { profile, table }).then(
      (value) => { if (!cancelled) { setSaved(value); setDraft(value); } },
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
    if (saving || !draft || !dirty || disabled) return;
    setSaving(true);
    setError("");
    try {
      await invoke<RecordVersionPolicy>("set_record_version_policy", {
        profile, table, expectedRevision: draft.revision, manual: draft.manual, buttons: draft.buttons, script: draft.script,
      });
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
        <Camera />{tr("version-actions")}
      </Button>
      <Dialog open={open} onOpenChange={(value) => { if (!value) void close(); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl" showCloseButton={!saving}>
          <DialogHeader>
            <DialogTitle>{tr("version-actions")} · {profile}.{table}</DialogTitle>
            <DialogDescription>{tr("version-actions-help")}</DialogDescription>
          </DialogHeader>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          {saved && draft ? <>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={draft.manual} disabled={saving}
                onCheckedChange={value => setDraft({ ...draft, manual: value === true })} />
              {tr("version-manual")}
            </label>
            <div className="grid gap-2">
              {draft.buttons.map((name, i) => <div key={i} className="flex items-center gap-2">
                <Input value={name} disabled={saving} aria-label={tr("version-name")} placeholder={tr("version-example")}
                  onChange={event => setDraft({ ...draft, buttons: draft.buttons.map((item, j) => i === j ? event.target.value : item) })} />
                <Button type="button" disabled={saving} variant="outline"
                  onClick={() => setDraft({ ...draft, buttons: draft.buttons.filter((_, j) => i !== j) })}>
                  {tr("common-remove")}
                </Button>
              </div>)}
              <Button className="justify-self-start" variant="outline" type="button" disabled={saving || draft.buttons.length >= 32}
                onClick={() => setDraft({ ...draft, buttons: [...draft.buttons, ""] })}>{tr("version-add-button")}</Button>
            </div>
            <code className="whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">(when (changed-to? {JSON.stringify(field)} "k") (create-version {label}))</code>
            <SteelEditor value={draft.script} onChange={script => setDraft({ ...draft, script })} columns={columns}
              compact currentTable={table} disabled={saving} label={tr("version-events")} />
          </> : !error && <p>{tr("common-loading")}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" disabled={saving} variant="outline" onClick={() => void close()}>{tr("common-cancel")}</Button>
            <Button type="button" disabled={saving || !dirty || disabled || draft?.buttons.some(name => !name.trim())} onClick={() => void save()}><Save />{tr("common-save")}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
