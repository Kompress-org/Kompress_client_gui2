import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { invoke } from "@/shared/api/transport";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";

type Group = { table: string; count: number; ids: string[]; more: boolean };
type Blockers = { groups: Group[]; restricted: boolean };

export function deletionBlockers(profile: string, table: string, id: string, child?: string, after?: string) {
  return invoke<Blockers>("list_deletion_blockers", { profile, table, id, child: child ?? null, after: after ?? null });
}

export function DeletionReview({ profile, table, id, initial, onClose, onOpen }: {
  profile: string; table: string; id: string; initial: Blockers;
  onClose: () => void; onOpen: (table: string, id: string) => void;
}) {
  const [groups, setGroups] = useState(initial.groups);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function more(group: Group) {
    setLoading(true);
    setError("");
    try {
      const result = await deletionBlockers(profile, table, id, group.table, group.ids[group.ids.length - 1]);
      const next = result.groups.find(row => row.table === group.table);
      setGroups(rows => rows.map(row => row.table === group.table
        ? { ...row, ids: [...row.ids, ...(next?.ids ?? [])], more: !!next?.more } : row));
    } catch (cause) { setError(translateError(cause)); }
    finally { setLoading(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{tr("row-no-delete", { table, id })}</DialogTitle>
        <DialogDescription>{tr("row-delete-first")}</DialogDescription>
      </DialogHeader>
      {groups.map(group => <section key={group.table} className="space-y-2 border-b pb-3">
        <h3 className="flex items-center justify-between font-medium">
          <span>{group.table}</span><span className="tabular-nums">{group.count}</span>
        </h3>
        {expanded && <div className="flex flex-wrap gap-1">
          {group.ids.map(child => <Button key={child} type="button" size="sm" variant="outline"
            onClick={() => { onClose(); onOpen(group.table, child); }}>#{child} <ExternalLink /></Button>)}
          {group.more && <Button variant="ghost" size="sm" disabled={loading} onClick={() => void more(group)}>{tr("gui-more")}</Button>}
        </div>}
      </section>)}
      {initial.restricted && <p className="text-sm text-muted-foreground">{tr("row-delete-restricted")}</p>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>{tr("common-cancel")}</Button>
        {!expanded && groups.length > 0 && <Button type="button" onClick={() => setExpanded(true)}>{tr("row-open-blockers")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
