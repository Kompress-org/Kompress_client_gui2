import { useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { canOpenTemplates } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import type { InvoiceTemplateFormat } from "@/documents/api";
import type { InvoiceTemplateSummary } from "@/documents/lib/invoiceTemplates";
import { attachmentLinkKey } from "@/documents/lib/templateDraft";
import { translate as tr, translateError } from "@/i18n";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { chooseProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceProfileNames } from "@/workspace/workspaceCache";
import { saveTemplate, type SaveResult } from "./saveTemplate";

const extensions = { typst: "typ", text: "txt" } as const;
const filename = (path: string) => path.split(/[\\/]/).at(-1) ?? "";
const stem = (path: string) => filename(path).replace(/\.(typ|txt)$/i, "");

/** Type, file, profile, name. With `template` only a new file for it is picked. */
export function AddTemplateDialog({ template, onClose, onSaved }: {
  template?: InvoiceTemplateSummary;
  onClose: () => void;
  onSaved: () => void;
}) {
  const session = useWorkspaceSession();
  const permissions = useAuth(auth => auth.permissions);
  const selectedProfile = useWorkspace(ws => ws.selectedProfile);
  const tree = useModuleTree(selectedProfile || "global");
  const [format, setFormat] = useState<InvoiceTemplateFormat>(template?.format ?? "typst");
  const [path, setPath] = useState("");
  const [chosen, setChosen] = useState(selectedProfile);
  const [name, setName] = useState(template?.templateName ?? "");
  const [ambiguous, setAmbiguous] = useState<Extract<SaveResult, { kind: "links" }>>();
  const [links, setLinks] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const guard = useGuardedAction(session, template);
  const profiles = useMemo(() => tree ? workspaceProfileNames(tree).filter(item =>
    canOpenTemplates(permissions, item) && enabledModulesInTree(tree, item).includes("documents")) : [], [tree, permissions]);
  const profile = profiles.includes(chosen) ? chosen : profiles.length === 1 ? profiles[0] : "";
  const unlinked = ambiguous?.lists.some(list => !links[attachmentLinkKey(ambiguous.root, list)]);

  function reset() {
    setError(""); setAmbiguous(undefined); setLinks({});
  }

  function pickType(next: InvoiceTemplateFormat) {
    if (next === format) return;
    reset(); setFormat(next); setPath("");
  }

  async function pickFile() {
    const picked = await open({ filters: [{ name: tr("gui-template-file"), extensions: [extensions[format]] }] });
    if (typeof picked !== "string") return;
    reset(); setPath(picked);
    // The file suggests a name until the person types one.
    if (!template) setName(current => current === stem(path) ? stem(picked) : current);
  }

  async function save(isCurrent: () => boolean) {
    if (!session) return;
    const current = () => isCurrent() && session.isCurrent();
    setBusy(true); setError("");
    try {
      // Only the selected profile can be changed, so the picked one gets selected.
      if (!await chooseProfile(profile) || !current()) return;
      const form = { format, path, profile, name: name.trim(), links, template };
      const result = await saveTemplate(form, { session, permissions, isCurrent: current });
      if (!current()) return;
      if (result.kind === "links") setAmbiguous(result);
      if (result.kind !== "saved") return;
      useWorkspace.getState().bumpSchemaRevision();
      toast.success(tr("profile-templates-saved", { name: form.name, profile }));
      onSaved();
    } catch (cause) {
      if (current()) setError(translateError(cause));
    } finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={visible => { if (!visible && !busy) onClose(); }}>
    <DialogContent className="max-h-[92dvh] min-w-0 overflow-auto sm:max-w-md" showCloseButton={!busy} aria-describedby={undefined}>
      <DialogHeader>
        <DialogTitle className="break-words">{template ? `${tr("invoice-update-layout")} · ${template.templateName}` : tr("template-add")}</DialogTitle>
      </DialogHeader>
      <form className="min-w-0 space-y-4" onSubmit={event => { event.preventDefault(); void guard(null, save); }}>
        {!template && <div className="grid grid-cols-2 gap-2" role="group" aria-label={tr("td-col-type")}>
          {(["typst", "text"] as const).map(item => <Button key={item} type="button" disabled={busy} aria-pressed={format === item}
            variant={format === item ? "default" : "outline"} onClick={() => pickType(item)}>{item === "typst" ? "Typst" : tr("template-add-text")}</Button>)}
        </div>}
        <Button type="button" variant="outline" className="w-full min-w-0" disabled={busy}
          onClick={() => void pickFile().catch(cause => setError(translateError(cause)))}>
          <FileUp /><span className="truncate">{filename(path) || tr("template-add-choose-file")}</span>
        </Button>
        {!template && <>
          <div className="space-y-1.5">
            <Label htmlFor="template-profile">{tr("documents-profile")}</Label>
            <Select value={profile} disabled={busy || !profiles.length} onValueChange={next => { reset(); setChosen(next); }}>
              <SelectTrigger id="template-profile" className="w-full"><SelectValue placeholder={tr("msg-choose-a-profile")} /></SelectTrigger>
              <SelectContent>{profiles.map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="template-name">{tr("invoice-template-name-placeholder")}</Label>
            <Input id="template-name" value={name} disabled={busy} onChange={event => setName(event.target.value)} />
          </div>
        </>}
        {ambiguous?.lists.map(list => {
          const key = attachmentLinkKey(ambiguous.root, list);
          return <div key={key} className="space-y-1.5">
            <Label htmlFor={key}>{tr("template-add-link", { table: list.table, parent: list.parent })}</Label>
            <Select value={links[key] ?? ""} disabled={busy} onValueChange={link => setLinks(current => ({ ...current, [key]: link }))}>
              <SelectTrigger id={key} className="w-full"><SelectValue placeholder={tr("text-template-choose-link")} /></SelectTrigger>
              <SelectContent>{list.links.map(link => <SelectItem key={link} value={link}>{link}</SelectItem>)}</SelectContent>
            </Select>
          </div>;
        })}
        {tree && !profiles.length && <FeedbackAlert tone="warning">{tr("template-add-no-profile")}</FeedbackAlert>}
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <DialogFooter>
          <Button type="submit" disabled={busy || !session || !path || !profile || !name.trim() || unlinked}>{tr("common-save")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
