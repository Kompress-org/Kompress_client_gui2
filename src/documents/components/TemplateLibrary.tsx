import { useState } from "react";
import { Copy, FileText, FileUp, Pencil, Search, Settings2, Trash2 } from "lucide-react";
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
  access: ProfileTemplateAccess;
  catalogue: InvoiceTemplateSummary[];
  installed: InvoiceTemplateSummary[];
  drafts: PrivateTemplateDraft[];
  loading: boolean;
  canRefresh: boolean;
  busy: boolean;
  deleteBusy: boolean;
  onRefresh: () => Promise<void>;
  onNew: () => void;
  onAdd: () => void;
  onOpen: (template: InvoiceTemplateSummary, action: "edit" | "copy") => void;
  onSettings: (template: InvoiceTemplateSummary) => void;
  /** Uses the version of the shared library in this profile. */
  onEnable: (template: InvoiceTemplateSummary) => void;
  onDelete: (template: InvoiceTemplateSummary) => void;
  onDetach: (template: InvoiceTemplateSummary) => void;
  onResume: (draft: PrivateTemplateDraft) => void;
  onDiscard: (draft: PrivateTemplateDraft) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const creator = props.access === "creator";
  const rows = libraryTemplates(props.catalogue, props.installed, filter, query, props.access);
  const drafts = filter === "drafts" || filter === "all" ? props.drafts.filter(draft =>
    [draft.name, draft.root, draft.filename].some(value => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))) : [];
  return <>
    <PageHeaderRow>
      <PageHeader icon={<FileText />} title={tr(creator ? "profile-templates-title" : "nav-document-templates")} description={props.profile} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={props.busy} onClick={props.onNew}><Pencil />{tr("template-write-text")}</Button>
        <Button onClick={props.onAdd}><FileUp />{tr("template-add")}</Button>
      </div>
    </PageHeaderRow>
    {creator && <p className="text-sm text-muted-foreground">{tr("profile-templates-scope", { profile: props.profile })}</p>}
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
          {Object.entries(filters).map(([key, label]) => (!creator || key !== "inactive")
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
          <p className="text-sm text-muted-foreground">{draft.root} {draft.filename}</p>
        </div>
        {!creator && draft.profileLocal && <Badge variant="outline">{tr("profile-templates-title")}</Badge>}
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
          {!creator && current.profileLocal && <Badge variant="outline">{tr("profile-templates-title")}</Badge>}
          {active && active.templateVersionId !== published.templateVersionId &&
            <Badge variant="outline">{tr("template-workspace-library-version", { version: versionLabel(published) })}</Badge>}
          <Badge variant={active ? "default" : "outline"}>{tr(active ? filters.active : filters.inactive)}</Badge>
          {current.ownedByMe && <Badge variant="secondary">{tr("profile-templates-mine")}</Badge>}
          <div className="flex flex-wrap gap-2">
            {canEdit && current.format === "text" && <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.onOpen(current, "edit")}>
              <Pencil />{tr("gui-edit")}
            </Button>}
            {canEdit && active && <Button size="sm" variant="outline" disabled={props.deleteBusy} onClick={() => props.onSettings(active)}>
              <Settings2 />{tr("msg-settings")}
            </Button>}
            {current.format === "text" && current.sourceCode && <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.onOpen(current, "copy")}>
              <Copy />{tr("template-workspace-copy")}
            </Button>}
            {!current.profileLocal && active?.templateVersionId !== published.templateVersionId && <Button size="sm" disabled={props.deleteBusy} onClick={() => props.onEnable(published)}>
              {tr(active ? "invoice-use-layout" : "template-enable")}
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
          {canEdit && active.existingTables && !active.profileLocal && <>{" "}{tr("text-template-attach-again")}</>}
        </FeedbackAlert>}
      </div>)}
      {!rows.length && !drafts.length && <p className="p-5 text-center text-sm text-muted-foreground">{tr(props.loading ? "common-loading" : "template-workspace-empty")}</p>}
    </div>
  </>;
}
