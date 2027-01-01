import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { translate as tr } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { Connection } from "../../api";
import { useTables } from "../tables";
import { resolveConnection } from "./resolve";

/** The connections read from a file, still with the names and ids used there. */
export type ImportFile = { name: string; connections: Connection[] };

/** Picks the connection of the file to compare with the saved one called `name`. */
export function ChooseConnection({ file, name, dirty, onChoose, onClose }: {
  file: ImportFile; name: string; dirty: boolean;
  onChoose: (connection: Connection, missing: string[]) => void; onClose: () => void;
}) {
  const { entries } = useTables();
  const [error, setError] = useState("");
  const connections = [...file.connections].sort((a, b) => Number(b.name === name) - Number(a.name === name));

  function choose(connection: Connection) {
    let resolved;
    try {
      resolved = resolveConnection(connection, entries);
    } catch {
      // A file can lack anything, such as the table of a row.
      return setError(tr("connect-import-incomplete", { name: connection.name }));
    }
    onChoose(resolved.connection, resolved.missing);
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="[overflow-wrap:anywhere]">
      <DialogHeader>
        <DialogTitle>{tr("connect-import-choose", { file: file.name })}</DialogTitle>
        <DialogDescription>{tr("connect-import-choose-help", { name })}</DialogDescription>
      </DialogHeader>
      {dirty && <FeedbackAlert tone="warning">{tr("connect-import-replaces")}</FeedbackAlert>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="max-h-[50dvh] min-w-0 divide-y overflow-y-auto rounded-md border">
        {connections.map((connection, i) => <Button key={i} variant="ghost" onClick={() => choose(connection)}
          className="h-auto w-full justify-between rounded-none px-3 py-3 text-left whitespace-normal focus-visible:ring-inset">
          <span className="min-w-0 space-y-1">
            <span className="flex flex-wrap items-center gap-2">
              {connection.name}
              {connection.name === name && <Badge variant="secondary">{tr("connect-import-same-name")}</Badge>}
            </span>
            <span className="block text-xs font-normal text-muted-foreground">
              {connection.source?.name} → {connection.groups.map(group => group.label || group.targets.map(row => row.table?.name).join(", ")).join(", ")}
            </span>
          </span>
          <ChevronRight className="text-muted-foreground" />
        </Button>)}
      </div>
    </DialogContent>
  </Dialog>;
}
