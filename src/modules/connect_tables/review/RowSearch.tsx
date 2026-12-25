import { useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { translate as tr } from "@/i18n";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { Button } from "@/shared/ui/button";

export function RowSearch({ profile, table, title, add, selected, pick }: {
  profile: string; table: string; title: string; add?: boolean; selected?: boolean; pick: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  function choose(raw: string) {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id < 1) return toast.error(tr("msg-cannot-open-the-selected-record"));
    pick(id);
  }

  return <>
    <Button variant={selected ? "ghost" : "outline"} className="h-auto min-h-8 max-w-full whitespace-normal" size="sm" onClick={() => setOpen(true)}>
      <Search />{tr(add ? "connect-review-add-row" : selected ? "connect-review-change" : "connect-review-search")}
    </Button>
    {open && <RecordPickDialog open onOpenChange={setOpen} profile={profile} fieldName={title} targetTable={table} onChoose={choose} />}
  </>;
}
