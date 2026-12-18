import { useRef, useState, type ReactNode } from "react";
import { Check, Columns2, FileText, ListFilter, PanelRight, Search, Table2, Trash2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import type { RecordCommand } from "@/records/components/RecordCommandBar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/shared/ui/sheet";

type RecordAction = Pick<RecordCommand, "id" | "label" | "run" | "keys" | "blocked"> & {
  group?: RecordCommand["group"] | "inspector";
  selected?: boolean;
  disabled?: boolean;
};

type RecordActionsProps = {
  badgeCount: number;
  actions: () => RecordAction[];
  columns: (close: () => void) => ReactNode;
};

export function RecordActions({ badgeCount, actions, columns }: RecordActionsProps) {
  const [open, setOpen] = useState(false);
  const handingOffFocus = useRef(false);

  function closeForAction() {
    // The chosen command can focus an editor, another tab, or a new dialog.
    handingOffFocus.current = true;
    setOpen(false);
  }

  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (next) handingOffFocus.current = false;
      setOpen(next);
    }}>
      <SheetTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <ListFilter />{tr("common-actions")}
          {badgeCount > 0 && <Badge variant="outline" className="font-mono text-xs">{badgeCount}</Badge>}
        </Button>
      </SheetTrigger>
      <SheetContent aria-describedby={undefined} className="gap-0 sm:max-w-[40rem]"
        onCloseAutoFocus={(event) => { if (handingOffFocus.current) event.preventDefault(); }}>
        <ActionList actions={actions} columns={columns} closeForAction={closeForAction} />
      </SheetContent>
    </Sheet>
  );
}

function ActionList({ actions, columns, closeForAction }: Pick<RecordActionsProps, "actions" | "columns"> & { closeForAction: () => void }) {
  const [query, setQuery] = useState("");
  const groups = [
    { id: "record", label: tr("record-command-group-record"), Icon: FileText },
    { id: "inspector", label: tr("record-inspector-toggle"), Icon: PanelRight },
    { id: "tabs", label: tr("record-command-group-tabs"), Icon: Table2 },
    { id: "navigate", label: tr("record-command-group-navigate"), Icon: Search },
    { id: "view", label: tr("record-command-group-view"), Icon: Columns2 },
    { id: "danger", label: tr("record-command-group-danger"), Icon: Trash2 },
  ];
  const needle = query.trim().toLocaleLowerCase();
  const matches = (label: string) => label.toLocaleLowerCase().includes(needle);
  const visible = actions().filter((action) => matches(action.label));
  const showColumns = matches(tr("record-grid-columns"));

  return (
    <>
      <SheetHeader className="gap-3 px-5 pb-3">
        <SheetTitle>{tr("common-actions")}</SheetTitle>
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          aria-label={tr("nav-search")} placeholder={tr("nav-search")} />
      </SheetHeader>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">
        {!visible.length && !showColumns && <p className="text-sm text-muted-foreground">{tr("msg-no-results")}</p>}
        <div className="gap-6 sm:columns-2">
          {groups.map(({ id, label, Icon }) => {
            const items = visible.filter((action) => (action.group ?? "record") === id);
            const withColumns = id === "view" && showColumns;
            if (!items.length && !withColumns) return null;
            return (
              <section key={id} aria-label={label} className="mb-4 break-inside-avoid">
                <h3 className="mb-1 flex items-center gap-2 border-b pb-2 text-sm font-semibold text-primary-text">
                  <Icon className="size-4" />{label}
                </h3>
                {items.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    disabled={action.disabled || !!action.blocked}
                    aria-pressed={action.selected}
                    title={action.blocked}
                    className={`flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 ${id === "danger" ? "text-destructive-text" : ""}`}
                    onClick={() => { closeForAction(); action.run(); }}
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">{action.label}</span>
                    {action.selected && <Check className="size-4 shrink-0" />}
                    {action.keys && <kbd className="max-w-1/2 text-right text-xs opacity-80 [overflow-wrap:anywhere]">{action.keys}</kbd>}
                  </button>
                ))}
                {withColumns && columns(closeForAction)}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
