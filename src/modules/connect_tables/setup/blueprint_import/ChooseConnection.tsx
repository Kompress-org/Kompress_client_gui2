import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import type { Connection } from "../../api";
import { loadFields, useTables } from "../tables";
import { IncompleteConnection } from "./references";
import { findTable, resolveConnection, usedTables } from "./resolve";

/** The connections read from a file, still with the names and ids used there. */
export type ImportFile = { name: string; connections: Connection[] };

/** Picks the connection of the file to compare with the saved one called `name`. */
export function ChooseConnection({ file, name, dirty, onChoose, onClose }: {
  file: ImportFile; name: string; dirty: boolean;
  onChoose: (connection: Connection, leftOut: string[]) => void; onClose: () => void;
}) {
  const tables = useTables();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  const sameName = (connection: Connection) => connection.name.trim().toLowerCase() === name.trim().toLowerCase();
  const connections = [...file.connections].sort((a, b) => Number(sameName(b)) - Number(sameName(a)));

  async function choose(connection: Connection) {
    setBusy(true);
    setError("");
    try {
      const used = usedTables(connection).flatMap(table => findTable(tables.entries, table) ?? []);
      const known = await Promise.all(used.map(async entry => (
        { ref: entry.ref, columns: (await loadFields(tables, entry)).map(field => field.column) })));
      if (!open.current) return;
      const resolved = resolveConnection(connection, known);
      onChoose(resolved.connection, resolved.leftOut);
    } catch (cause) {
      if (open.current) setError(cause instanceof IncompleteConnection
        ? tr("connect-import-incomplete", { name: connection.name }) : translateError(cause));
    } finally {
      if (open.current) setBusy(false);
    }
  }

  return <Dialog open onOpenChange={next => { if (!next) onClose(); }}>
    <DialogContent className="[overflow-wrap:anywhere]">
      <DialogHeader>
        <DialogTitle>{tr("connect-import-choose", { file: file.name })}</DialogTitle>
        <DialogDescription>{tr("connect-import-choose-help", { name })}</DialogDescription>
      </DialogHeader>
      {dirty && <FeedbackAlert tone="warning">{tr("connect-import-replaces")}</FeedbackAlert>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="grid min-w-0 gap-2" aria-busy={busy}>
        {connections.map(connection => <Button key={connection.name} variant="outline" disabled={busy} onClick={() => choose(connection)}
          className="h-auto min-w-0 flex-col items-start gap-1 py-2 text-left whitespace-normal">
          <span className="flex max-w-full flex-wrap items-center gap-2">
            {connection.name}
            {sameName(connection) && <Badge variant="secondary">{tr("connect-import-same-name")}</Badge>}
          </span>
          <span className="max-w-full text-sm font-normal text-muted-foreground">
            {connection.source?.name} → {connection.groups.map(group => group.label || group.key).join(", ")}
          </span>
        </Button>)}
      </div>
      {busy && <LoadingStatus label={tr("common-loading")} />}
    </DialogContent>
  </Dialog>;
}
