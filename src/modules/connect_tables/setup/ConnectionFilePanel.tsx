import { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readFile, stat, writeTextFile } from "@tauri-apps/plugin-fs";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateSystemMessage } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { requestConfirm } from "@/shared/utils/confirmService";
import { connectApi } from "../api";
import { bulkChoices, ConnectionImportAction, importRequest, initialChoices, type ConnectionFile } from "./connectionFiles";

const maxFileBytes = 3 * 1024 * 1024;

function filters() {
  return [{ name: tr("connect-file-filter"), extensions: ["json"] }];
}

function allowed(current: () => boolean) {
  return current() && canManage(useAuth.getState().permissions, STRUCT_TABLE);
}

export async function chooseConnectionFile(profile: string, current: () => boolean): Promise<ConnectionFile | undefined> {
  const path = await open({ multiple: false, filters: filters() });
  if (!path || !allowed(current)) return;
  const info = await stat(path);
  if (!allowed(current)) return;
  if (!info.isFile) throw new Error(tr("server-connect-file"));
  if (info.size > maxFileBytes) throw new Error(tr("server-connect-file-size"));
  const bytes = await readFile(path);
  if (!allowed(current)) return;
  if (bytes.length > maxFileBytes) throw new Error(tr("server-connect-file-size"));
  let json: string;
  try {
    json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(tr("connect-file-encoding"));
  }
  const source = { profile, json };
  const plan = await connectApi.planImport(source);
  if (allowed(current)) return { kind: "import", path, source, plan };
}

function actionLabel(action: ConnectionImportAction) {
  switch (action) {
    case ConnectionImportAction.Create: return tr("connect-file-create");
    case ConnectionImportAction.Replace: return tr("connect-file-replace");
    case ConnectionImportAction.Unchanged: return tr("connect-file-unchanged");
    default: return tr("connect-file-invalid");
  }
}

export function ConnectionFilePanel({ profile, file: initialFile, busy, run, cancel, finish }: {
  profile: string; file: ConnectionFile; busy: boolean;
  run: (action: (current: () => boolean) => Promise<void>) => Promise<void>;
  cancel: () => void;
  finish: (current: () => boolean) => Promise<void>;
}) {
  const [file, setFile] = useState(initialFile);
  const [selected, setSelected] = useState(() => initialChoices(file));
  const [needsReview, setNeedsReview] = useState(false);
  const importing = file.kind === "import";
  const choices = bulkChoices(file);
  const request = importing ? importRequest(file, profile, selected) : undefined;
  const canSubmit = importing ? !!request && !needsReview : selected.size > 0;
  function choose(names: string[], checked: boolean) {
    setSelected(previous => {
      const next = new Set(previous);
      for (const name of names) {
        if (checked) next.add(name);
        else next.delete(name);
      }
      return next;
    });
  }

  async function reviewAgain(current: () => boolean) {
    if (file.kind !== "import" || profile !== file.source.profile || !allowed(current)) return;
    const plan = await connectApi.planImport(file.source);
    if (!allowed(current)) return;
    const reviewed = { ...file, plan };
    setFile(reviewed);
    setSelected(initialChoices(reviewed));
    setNeedsReview(false);
  }

  async function submit(current: () => boolean) {
    if (!allowed(current) || !canSubmit) return;
    if (file.kind === "export") {
      const { json } = await connectApi.exportConnections(profile, file.names.filter(name => selected.has(name)));
      if (!allowed(current)) return;
      const path = await save({ defaultPath: `${profile}.kompress-connections.json`, filters: filters() });
      if (!path || !allowed(current)) return;
      await writeTextFile(path, json);
    } else {
      if (!request) return;
      if (request.replace.length && !await requestConfirm({
        title: tr("connect-file-confirm-title", { profile }),
        description: tr("connect-file-confirm-detail"),
        children: <ul className="list-disc pl-5">{request.replace.map(name => <li key={name}>{name}</li>)}</ul>,
        confirmLabel: tr("connect-file-confirm"),
        destructive: true,
      })) return;
      if (!allowed(current)) return;
      try {
        await connectApi.importConnections(request);
      } catch (cause) {
        if (current()) setNeedsReview(true);
        throw cause;
      }
    }
    if (current()) await finish(current);
  }

  return <>
    <div>
      <h2 className="text-lg font-semibold">{tr(importing ? "connect-file-import-title" : "connect-file-export-title", { profile })}</h2>
      {importing && <p className="text-muted-foreground">{file.path}</p>}
    </div>
    {importing && file.plan.items.some(item => item.action === ConnectionImportAction.Invalid) &&
      <FeedbackAlert tone="warning">{tr("connect-file-invalid-help")}</FeedbackAlert>}
    <fieldset disabled={busy || needsReview} className="min-w-0 space-y-2">
      {choices.length > 0 && <label className="flex items-center gap-2 p-2 font-medium">
        <Checkbox checked={choices.every(name => selected.has(name))} onCheckedChange={value => choose(choices, value === true)} />
        {tr(importing ? "connect-file-all-new" : "connect-file-all")}
      </label>}
      {file.kind === "export" ? file.names.map(name =>
        <label key={name} className="flex items-center gap-2 rounded-md border p-2">
          <Checkbox checked={selected.has(name)} onCheckedChange={value => choose([name], value === true)} />
          {name}
        </label>
      ) : file.plan.items.map(({ name, action, detail, duplicate_of }) => {
        const selectable = action === ConnectionImportAction.Create || action === ConnectionImportAction.Replace;
        return <label key={name} className="flex items-start gap-2 rounded-md border p-2">
          <Checkbox className="mt-0.5" checked={selected.has(name)} disabled={!selectable}
            onCheckedChange={value => choose([name], value === true)} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap justify-between gap-x-3">
              <span className="font-medium">{name}</span>
              <span className={action === ConnectionImportAction.Invalid ? "text-destructive-text" : "text-muted-foreground"}>{actionLabel(action)}</span>
            </span>
            {duplicate_of && <span className="block text-muted-foreground">{tr("connect-file-duplicate", { name: duplicate_of })}</span>}
            {detail && <span className="block text-muted-foreground">{translateSystemMessage(detail)}</span>}
          </span>
        </label>;
      })}
    </fieldset>
    <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t bg-background py-2">
      <span className="mr-auto">{tr("connect-file-selected", { count: selected.size })}</span>
      <Button variant="outline" disabled={busy} onClick={cancel}>{tr("common-cancel")}</Button>
      {importing && <Button variant="outline" disabled={busy} onClick={() => run(reviewAgain)}>{tr("connect-file-review-again")}</Button>}
      <Button disabled={busy || !canSubmit} onClick={() => run(submit)}>
        {tr(busy ? "msg-working" : importing ? "connect-file-apply" : "connect-file-save")}
      </Button>
    </div>
  </>;
}
