import type { ReactNode } from "react";
import { translate as tr } from "@/i18n";
import type { TextPdfLayout, TextTemplateAttachment } from "@/documents/api";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";

export function TemplateReview({ name, profile, table, layout, attachment, fields, version, publish, profileLocal, busy, error, children, advanced, activeVersion, libraryVersion, onCancel }: {
  name: string;
  profile: string;
  table: string;
  layout?: TextPdfLayout;
  attachment?: TextTemplateAttachment;
  fields: string[];
  version: string;
  publish: boolean;
  profileLocal?: boolean;
  busy: boolean;
  advanced?: boolean;
  activeVersion?: string;
  libraryVersion?: string;
  error?: string;
  children: ReactNode;
  onCancel: () => void;
}) {
  return <Dialog open onOpenChange={open => { if (!open && !busy) onCancel(); }}>
    <DialogContent className={advanced ? "max-h-[94dvh] min-w-0 overflow-auto sm:max-w-5xl" : "sm:max-w-2xl"} showCloseButton={!busy}>
      <DialogHeader>
        <DialogTitle>{tr("template-workspace-review")}</DialogTitle>
        <DialogDescription className="break-words">{name} · {version}</DialogDescription>
      </DialogHeader>
      <dl className="grid min-w-0 grid-cols-[minmax(0,35%)_minmax(0,1fr)] gap-x-4 gap-y-2 break-words text-sm">
        <dt>{tr("documents-profile")}</dt><dd className="font-semibold">{profile}</dd>
        {activeVersion && <><dt>{tr("template-workspace-active")}</dt><dd>{activeVersion}</dd></>}
        {publish && libraryVersion && <><dt>{tr("nav-document-templates")}</dt><dd>{tr("template-workspace-library-version", { version: libraryVersion })}</dd></>}
        <dt>{tr("blueprint-detail-source-table")}</dt><dd>{table}</dd>
        {attachment?.lists.map(list => <div key={list.collection_path} className="contents">
          <dt>{list.collection_path}</dt><dd>{list.table_name}.{list.parent_link}</dd>
        </div>)}
        <dt>{tr("text-template-kind-fields")}</dt><dd className="max-h-24 overflow-auto">{fields.join(", ")}</dd>
        {layout && <>
          <dt>{tr("text-template-pdf-paper")}</dt>
          <dd>{layout.paper === "a4" ? "A4" : "Letter"} · {tr(layout.orientation === "portrait" ? "text-template-pdf-portrait" : "text-template-pdf-landscape")} · {layout.font_size_pt} pt</dd>
          <dt>{tr("text-template-pdf-margins")}</dt>
          <dd>{tr("text-template-pdf-top")} {layout.margin_top_mm} · {tr("text-template-pdf-right")} {layout.margin_right_mm} · {tr("text-template-pdf-bottom")} {layout.margin_bottom_mm} · {tr("text-template-pdf-left")} {layout.margin_left_mm}</dd>
        </>}
      </dl>
      <FeedbackAlert tone="info">
        {profileLocal && <>{tr("profile-templates-scope", { profile })}{" "}</>}
        {publish && <>{tr("template-workspace-shared")}{" "}</>}{tr("template-workspace-impact")}
      </FeedbackAlert>
      {error && <FeedbackAlert tone="error">{error}</FeedbackAlert>}
      {advanced && <div className="min-w-0 overflow-auto">{children}</div>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onCancel}>{tr("common-cancel")}</Button>
        {!advanced && children}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
