import { useEffect, useMemo, useState } from "react";
import { ChevronRight, FileText, FolderTree, Table2 } from "lucide-react";
import { DocumentState, documentSourceKey, documentTitle, type DocumentSnapshot, type DocumentSource } from "@/documents/lib/documentSnapshot";
import { issuedTemplate, issueSources, sourcePathLabel, sourceMember } from "@/documents/lib/documentSources";
import type { Template } from "@/documents/useDocumentPreview";
import { translate as tr, translateError } from "@/i18n";
import { SnapshotGraph } from "@/records/history/versions/SnapshotGraph";
import type { VersionMember } from "@/records/history/versions/versionGraph";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";

type SourcesProps = {
  profile: string;
  document: DocumentSnapshot;
  template?: Template;
  templatePending: boolean;
};

function RecordRow({ source, sources, profile, onOpen }: {
  source: DocumentSource;
  sources: readonly DocumentSource[];
  profile: string;
  onOpen: (target: DocumentSource) => void;
}) {
  const via = sourcePathLabel(source, sources);
  const label = `${source.profile_name === profile ? "" : `${source.profile_name} / `}${source.table_name} #${source.record_id}`;
  if (source.member_index == null) {
    return (
      <div className="space-y-1 px-3 py-2 [overflow-wrap:anywhere]">
        <p>{label}</p>
        <p className="text-xs text-muted-foreground">{tr("documents-no-saved-record")}</p>
      </div>
    );
  }
  return (
    <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal px-3 py-2.5 text-left" onClick={() => onOpen(source)}>
      <Table2 className="text-muted-foreground" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {label}
        {via && <span className="block text-xs text-muted-foreground">{via}</span>}
      </span>
      <ChevronRight />
    </Button>
  );
}

function SourceList({ profile, document, template, templatePending }: SourcesProps) {
  const [target, setTarget] = useState<DocumentSource>();
  const [members, setMembers] = useState<VersionMember[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!target || members) return;
    let cancelled = false;
    setError("");
    void invoke<VersionMember[]>("read_document_sources", {
      profile, documentId: document.document_id, revision: document.version_number,
    }).then(
      result => { if (!cancelled) setMembers(result); },
      reason => { if (!cancelled) setError(translateError(reason)); },
    );
    return () => { cancelled = true; };
  }, [target, members, profile, document.document_id, document.version_number]);
  const index = target && members && sourceMember(target, members);
  const sources = useMemo(() => issueSources(document), [document]);
  if (!sources) return null;
  const { root, groups, templateVersion } = sources;
  const saved = issuedTemplate(template, document.template_version_id, templateVersion);
  const layout = saved?.pdf_layout;
  return (
    <>
      <div hidden={!!target} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain text-sm">
        <div className="space-y-1.5">
          <h3 className="font-medium">{templateVersion ? tr("documents-template-version", { version: String(templateVersion) }) : tr("gui-template")}</h3>
          {saved ? (
            <details className="rounded-md border">
              <summary className="cursor-pointer rounded-md px-3 py-2.5 font-medium [overflow-wrap:anywhere] hover:bg-accent">
                <FileText className="mx-1.5 inline size-4 text-muted-foreground" /> {saved.template_name}
              </summary>
              {layout && (
                <div className="space-y-1 border-t px-3 py-2 text-xs">
                  <p>
                    {layout.paper === "a4" ? "A4" : "Letter"} · {tr(layout.orientation === "portrait" ? "text-template-pdf-portrait" : "text-template-pdf-landscape")}
                    {" · "}{tr("text-template-pdf-size")} {layout.font_size_pt}
                  </p>
                  <p className="text-muted-foreground">
                    {tr("text-template-pdf-margins")} · {tr("text-template-pdf-top")} {layout.margin_top_mm}
                    {" · "}{tr("text-template-pdf-right")} {layout.margin_right_mm}
                    {" · "}{tr("text-template-pdf-bottom")} {layout.margin_bottom_mm}
                    {" · "}{tr("text-template-pdf-left")} {layout.margin_left_mm}
                  </p>
                </div>
              )}
              <pre className="max-h-[45dvh] select-text overflow-auto border-t bg-muted/40 p-3 text-xs">{saved.source_code}</pre>
            </details>
          ) : (
            <p role="status" className="text-muted-foreground">{templatePending ? tr("common-loading") : tr("documents-template-version-missing")}</p>
          )}
        </div>
        <div className="space-y-1.5">
          <h3 className="font-medium">{tr("documents-source")}</h3>
          <div className="rounded-md border">
            {root ? <RecordRow source={root} sources={document.source_records} profile={profile} onOpen={setTarget} />
              : <p className="p-3 text-muted-foreground">{tr("documents-no-saved-record")}</p>}
          </div>
        </div>
        {groups.length > 0 && (
          <section className="space-y-1.5">
            <h3 className="font-medium">{tr("documents-source-records")}</h3>
            {groups.map((group) => group.rows.length === 1 ? (
              <div key={documentSourceKey(group.rows[0])} className="rounded-md border">
                <RecordRow source={group.rows[0]} sources={document.source_records} profile={profile} onOpen={setTarget} />
              </div>
            ) : (
              <details key={JSON.stringify([group.profile, group.table])} className="rounded-md border">
                <summary className="cursor-pointer rounded-md px-3 py-2.5 font-medium [overflow-wrap:anywhere] hover:bg-accent">
                  {group.profile !== profile && `${group.profile} / `}{group.table} ({group.rows.length})
                </summary>
                <div className="max-h-60 divide-y overflow-y-auto border-t">
                  {group.rows.map((row) => <RecordRow key={documentSourceKey(row)} source={row} sources={document.source_records} profile={profile} onOpen={setTarget} />)}
                </div>
              </details>
            ))}
          </section>
        )}
        <details className="border-t pt-3">
          <summary className="cursor-pointer font-medium">{tr("documents-saved-input")}</summary>
          <pre className="mt-2 max-h-[45dvh] select-text overflow-auto rounded-md bg-muted/50 p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{document.data_json}</pre>
        </details>
      </div>
      {target && <div className="min-h-0 space-y-3 overflow-y-auto">
        <Button type="button" variant="outline" onClick={() => setTarget(undefined)}>{tr("common-back")}</Button>
        {error ? <ErrorAlert>{error}</ErrorAlert>
          : !members ? <p>{tr("common-loading")}</p>
          : index === undefined ? <p>{tr("documents-no-saved-record")}</p>
          : <SnapshotGraph initialIndex={index} first={{ members, title: documentTitle(document) }} />}
      </div>}
    </>
  );
}

export function DocumentSources({ disabled, ...props }: SourcesProps & { disabled: boolean }) {
  const { document, profile } = props;
  if (document.state !== DocumentState.Finalized) return null;
  return (
    <Dialog key={JSON.stringify([profile, document.document_id, document.version_number])}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled}><FolderTree />{tr("documents-view-sources")}</Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="pr-6">
          <DialogTitle className="[overflow-wrap:anywhere]">
            {documentTitle(document)} · {tr("dynamic-v-version", { version: String(document.document_version) })}
          </DialogTitle>
          <DialogDescription>
            {document.finalized_at && <>{tr("documents-issued-at", { time: formatLocalDateTime(document.finalized_at, "minute") })} · </>}
            {tr("gui-read-only")}
          </DialogDescription>
        </DialogHeader>
        <SourceList {...props} />
      </DialogContent>
    </Dialog>
  );
}
