import { useState } from "react";
import { Copy, FilePlus, FileText, FileUp, Pencil, Search, Trash2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import type { ProfileTemplateAccess } from "@/auth/authz";
import { libraryTemplates, type InvoiceTemplateSummary, type LibraryFilter } from "@/documents/lib/invoiceTemplates";
import type { PrivateTemplateDraft } from "@/documents/lib/templateDraft";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageHeaderRow } from "@/shared/layout/PageLayout";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

export function versionLabel(template: InvoiceTemplateSummary) {
  return template.version ? `v${template.version}` : tr("template-workspace-unissued");
}

const filters = {
  all: "documents-all",
  active: "template-workspace-active",
  inactive: "template-workspace-inactive",
  drafts: "template-workspace-private",
} as const;

export function TemplateLibrary(props: {
  profile: string;
  profileAccess?: ProfileTemplateAccess;
  onSwitchScope?: () => void;
  catalogue: InvoiceTemplateSummary[];
  enabled: InvoiceTemplateSummary[];
  drafts: PrivateTemplateDraft[];
  loading: boolean;
  canRefresh: boolean;
  busy: boolean;
  deleteBusy: boolean;
  onRefresh: () => Promise<void>;
  onNew: () => void;
  onImport: (format: InvoiceTemplateSummary["format"]) => void;
  onOpen: (template: InvoiceTemplateSummary, action: "edit" | "copy" | "manage") => void;
  onDelete: (template: InvoiceTemplateSummary) => void;
  onDetach: (template: InvoiceTemplateSummary) => void;
  onResume: (draft: PrivateTemplateDraft) => void;
  onDiscard: (draft: PrivateTemplateDraft) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const rows = libraryTemplates(props.catalogue, props.enabled, filter, query, props.profileAccess);
  const drafts = filter === "drafts" || filter === "all" ? props.drafts.filter(draft =>
    [draft.name, draft.root, draft.createTable, draft.filename].some(value => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))) : [];
  return <>
    <PageHeaderRow>
      <PageHeader icon={<FileText />} title={tr(props.profileAccess ? "profile-templates-title" : "nav-document-templates")} description={props.profile} />
      <div className="flex flex-wrap gap-2">
        {props.onSwitchScope && <Button variant="outline" disabled={props.busy} onClick={props.onSwitchScope}>
          {tr(props.profileAccess ? "profile-templates-library" : "profile-templates-title")}
        </Button>}
        <Button variant="outline" disabled={props.busy} onClick={() => props.onImport("typst")}><FileUp />{tr("invoice-import-typst-file")}</Button>
        <Button variant="outline" disabled={props.busy} onClick={() => props.onImport("text")}><FileUp />{tr("invoice-import-text-file")}</Button>
        <Button disabled={props.busy} onClick={props.onNew}><FilePlus />{tr("nav-new-document-template")}</Button>
      </div>
    </PageHeaderRow>
    {props.profileAccess && <p className="text-sm text-muted-foreground">{tr("profile-templates-scope", { profile: props.profile })}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-0 flex-1 basis-56">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)}
          aria-label={tr("template-workspace-search")} placeholder={tr("template-workspace-search")} />
      </label>
      <Select value={filter} onValueChange={value => {
        if (value === "all" || value === "active" || value === "inactive" || value === "drafts") setFilter(value);
      }}>
        <SelectTrigger aria-label={tr("template-workspace-filter")}><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(filters).map(([key, label]) => (!props.profileAccess || key !== "inactive")
            && <SelectItem key={key} value={key}>{tr(label)}</SelectItem>)}
        </SelectContent>
      </Select>
      <RefreshButton loading={props.loading} disabled={!props.canRefresh} onRefresh={props.onRefresh} />
    </div>
    {drafts.length > 0 && <p className="text-sm text-muted-foreground">{tr("template-workspace-lifetime")}</p>}
    <div className="divide-y rounded-lg border bg-card">
      {drafts.map(draft => <div key={draft.id} className="flex flex-wrap items-center gap-3 p-3">
        <div className="min-w-0 flex-1 basis-48 break-words">
          <h3 className="font-medium">{draft.name.trim() || tr("nav-new-document-template")}</h3>
          <p className="text-sm text-muted-foreground">{draft.createTable ?? draft.root} {draft.filename}</p>
        </div>
        <Badge variant="secondary">{tr(draft.registered ? "template-workspace-pending" : "template-workspace-private")}</Badge>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.onResume(draft)}>{tr("template-workspace-resume")}</Button>
          <Button size="sm" variant="ghost" disabled={props.busy} onClick={() => props.onDiscard(draft)}>{tr("common-discard")}</Button>
        </div>
      </div>)}
      {rows.map(({ current, active, published, canDelete, canEdit, canDetach }) => <div key={current.templateId} className="space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-48 break-words">
            <h3 className="font-medium">{current.templateName}</h3>
            <p className="text-sm text-muted-foreground">{current.inputTableName} · {versionLabel(current)} · {current.format === "text" ? tr("text-template-title") : "Typst"}</p>
          </div>
          {active && active.templateVersionId !== published.templateVersionId &&
            <Badge variant="outline">{tr("template-workspace-library-version", { version: versionLabel(published) })}</Badge>}
          <Badge variant={active ? "default" : "outline"}>{tr(active ? filters.active : filters.inactive)}</Badge>
          {current.ownedByMe && <Badge variant="secondary">{tr("profile-templates-mine")}</Badge>}
          <div className="flex flex-wrap gap-2">
            {canEdit && <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.onOpen(current, "edit")}>
              <Pencil />{tr(current.format === "text" ? "gui-edit" : "invoice-update-layout")}
            </Button>}
            {current.format === "text" && current.sourceCode && <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.onOpen(current, "copy")}>
              <Copy />{tr("template-workspace-copy")}
            </Button>}
            {!props.profileAccess && <Button size="sm" variant="ghost" disabled={props.busy} onClick={() => props.onOpen(published, "manage")}>
              {tr(active ? "template-workspace-manage" : "invoice-enable-for-profile")}
            </Button>}
            {canDetach && <Button size="sm" variant="outline" disabled={props.deleteBusy} onClick={() => props.onDetach(current)}>
              {tr("text-template-detach")}
            </Button>}
            {canDelete && <Button size="sm" variant="ghost" className="text-destructive-text" disabled={props.deleteBusy} onClick={() => props.onDelete(published)}>
              <Trash2 />{tr("template-workspace-delete")}
            </Button>}
          </div>
        </div>
        {active?.lostFields && <FeedbackAlert tone="warning">
          {tr("text-template-lost-column", { name: active.templateName, fields: active.lostFields.join(", ").replaceAll("[]", "") })}
          {active.existingTables && <>{" "}{tr("text-template-attach-again")}</>}
        </FeedbackAlert>}
      </div>)}
      {!rows.length && !drafts.length && <p className="p-5 text-center text-sm text-muted-foreground">{tr(props.loading ? "common-loading" : "template-workspace-empty")}</p>}
    </div>
  </>;
}
