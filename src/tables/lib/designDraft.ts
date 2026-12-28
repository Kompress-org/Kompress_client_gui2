import type { LedgerPostingDefinition } from "../api.ts";

export function hasTableDraft(draft: {
  created: boolean; name: string; columns: unknown[]; pending: boolean; defaultsChanged: boolean;
}) {
  return draft.pending || (!draft.created && (!!draft.name.trim() || draft.columns.length > 0 || draft.defaultsChanged));
}

export function samePostings(saved: LedgerPostingDefinition[], draft: LedgerPostingDefinition[]) {
  return saved.length === draft.length && draft.every((posting, index) => {
    const previous = saved[index];
    return posting.link_column === previous.link_column && posting.target_column === previous.target_column
      && posting.date_column === previous.date_column && (posting.direction ?? 0) === (previous.direction ?? 0);
  });
}

type DesignColumn = {
  column_id: string;
  unique: boolean;
  ledger_postings: LedgerPostingDefinition[];
};

export function columnDraftChanges(columns: DesignColumn[], unique: Record<string, boolean>,
  ledger: { columnId: string; postings: LedgerPostingDefinition[] } | null) {
  const saved = columns.find((column) => column.column_id === ledger?.columnId);
  return {
    uniqueDirty: columns.some((column) => (unique[column.column_id] ?? column.unique) !== column.unique),
    ledgerDirty: !!ledger && !!saved && !samePostings(saved.ledger_postings, ledger.postings),
  };
}

// A reload replaces persisted settings, but keeps unsubmitted column additions.
export function losesDesignEdits(
  drafts: { settings: boolean; presentation: boolean; rename: boolean; aliasColumns: string[] },
  saving?: "presentation" | "rename" | { aliasColumn: string },
) {
  return drafts.settings || (drafts.presentation && saving !== "presentation") || (drafts.rename && saving !== "rename")
    || drafts.aliasColumns.some((column) => typeof saving !== "object" || column !== saving.aliasColumn);
}
