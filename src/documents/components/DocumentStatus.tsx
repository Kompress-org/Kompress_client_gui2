import { Archive, CheckCircle2, FilePenLine } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Badge } from "@/shared/ui/badge";

export function DocumentStatus({ state, archiveEntryId, expanded }: {
  state: "draft" | "finalized";
  archiveEntryId?: string | null;
  expanded?: boolean;
}) {
  const draft = state === "draft";
  const Icon = draft ? FilePenLine : CheckCircle2;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <Badge variant="outline" className={draft ? "bg-warning-surface text-warning-surface-foreground" : "bg-success-surface text-success-surface-foreground"}>
        <Icon aria-hidden className={draft ? "text-(--warning-marker)" : "text-(--success-marker)"} />
        {draft ? tr("documents-state-draft") : tr("record-documents-state-finalized")}
      </Badge>
      {!draft && archiveEntryId && (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={tr("documents-in-archive")}>
          <Archive className="size-3.5" aria-hidden="true" />
          <span className={expanded ? undefined : "sr-only"}>{tr("documents-in-archive")}</span>
        </span>
      )}
    </span>
  );
}
