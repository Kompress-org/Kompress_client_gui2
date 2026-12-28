import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Badge } from "@/shared/ui/badge";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { translateError } from "@/i18n";
import { connectionsApi as api, type DeviceSession } from "./api";
import { confirmLeaveWorkspace } from "@/shared/utils/unsaved";
import { twoFactor } from "@/auth/two_factor/api";
import { deviceSessionStatus } from "./workflow";

type Confirmation = { kind: "all" } | { kind: "others" } | { kind: "device"; session: DeviceSession };

export function DevicesPanel() {
  useUiLanguage();
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  useSyncExternalStore(subscribeDateOrder, getDateOrder);
  useEffect(() => {
    let active = true;
    void api.sessions().then((value) => { if (active) setSessions(value); }).catch((error) => { if (active) setError(translateError(error)); });
    return () => { active = false; };
  }, []);
  async function run(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError("");
    try { await work(); } catch (error) { setError(translateError(error)); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function confirm() {
    if (!confirmation) return;
    const action = confirmation;
    await run(async () => {
      if ((action.kind === "all" || (action.kind === "device" && action.session.current)) && !await confirmLeaveWorkspace()) return;
      if (action.kind === "all") await api.revokeAll();
      else if (action.kind === "others") await twoFactor.revokeOtherSessions();
      else await api.revoke(action.session.id);
      setConfirmation(null);
      if (action.kind === "all" || (action.kind === "device" && action.session.current)) {
        window.location.hash = "#/login";
        window.location.reload();
      } else setSessions(await api.sessions());
    });
  }
  const statusLabel = (session: DeviceSession) => ({ signed_out: uiMessage("ui-message-80c6e7caffee"), expired: uiMessage("security-expired"), active: uiMessage("server-active") })[deviceSessionStatus(session)];
  const deviceLabel = (session: DeviceSession) => session.current ? uiMessage("security-device-current", { name: session.device_label }) : session.device_label;
  return <Card role="group" aria-label={uiMessage("ui-message-d223f894cb67")}>
    <CardHeader className="max-sm:px-4"><CardTitle className="flex items-center gap-1.5">{uiMessage("ui-message-d223f894cb67")}<Hint id="ui-message-e8515e877987" /></CardTitle></CardHeader>
    <CardContent className="space-y-4 max-sm:px-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="flex flex-wrap gap-2 max-sm:flex-col max-sm:[&>button]:min-h-10">
        <RefreshButton disabled={busy} onRefresh={() => run(async () => setSessions(await api.sessions()))} />
        <Button variant="outline" disabled={busy || !sessions?.some((session) => !session.current && deviceSessionStatus(session) === "active")} onClick={() => { setError(""); setConfirmation({ kind: "others" }); }}>{uiMessage("ui-message-e6a6e8627612")}</Button>
        <Button variant="destructive" disabled={busy || !sessions?.some((session) => deviceSessionStatus(session) === "active")} onClick={() => { setError(""); setConfirmation({ kind: "all" }); }}>{uiMessage("ui-message-931629414a62")}</Button>
      </div>
      {!sessions && !error && <p role="status">{uiMessage("ui-message-b3f4c73bd205")}</p>}
      {sessions?.length === 0 && <p className="text-sm text-muted-foreground">{uiMessage("ui-message-92c03a56917b")}</p>}
      {!!sessions?.length && <ul className="divide-y rounded-md border md:hidden">
        {sessions.map((session) => <li key={session.id} className="space-y-2 p-3">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <p className="min-w-0 break-words text-sm font-medium">{deviceLabel(session)}</p>
            <Badge variant={deviceSessionStatus(session) === "active" ? "secondary" : "outline"} className="shrink-0">{statusLabel(session)}</Badge>
          </div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
            <dt className="text-muted-foreground">{uiMessage("ui-message-06475633ed3e")}</dt><dd className="break-words">{formatLocalDateTime(session.last_activity_at)}</dd>
            <dt className="text-muted-foreground">{uiMessage("ui-message-f6725f3af08a")}</dt><dd className="break-words">{formatLocalDateTime(session.expires_at)}</dd>
          </dl>
          <Button variant="outline" className="min-h-10 w-full" disabled={busy || deviceSessionStatus(session) !== "active"} onClick={() => { setError(""); setConfirmation({ kind: "device", session }); }}>{uiMessage("nav-sign-out")}</Button>
        </li>)}
      </ul>}
      {!!sessions?.length && <div className="hidden md:block"><Table>
        <TableHeader><TableRow><TableHead>{uiMessage("ui-message-6ba0bdeccb42")}</TableHead><TableHead>{uiMessage("ui-message-06475633ed3e")}</TableHead><TableHead>{uiMessage("ui-message-f6725f3af08a")}</TableHead><TableHead>{uiMessage("bank-status")}</TableHead><TableHead><span className="sr-only">{uiMessage("reports-action-kind")}</span></TableHead></TableRow></TableHeader>
        <TableBody>{sessions.map((session) => <TableRow key={session.id}>
          <TableCell>{deviceLabel(session)}</TableCell>
          <TableCell>{formatLocalDateTime(session.last_activity_at)}</TableCell>
          <TableCell>{formatLocalDateTime(session.expires_at)}</TableCell>
          <TableCell>{statusLabel(session)}</TableCell>
          <TableCell><Button variant="outline" disabled={busy || deviceSessionStatus(session) !== "active"} onClick={() => { setError(""); setConfirmation({ kind: "device", session }); }}>{uiMessage("nav-sign-out")}</Button></TableCell>
        </TableRow>)}</TableBody>
      </Table></div>}
      <ConfirmDialog open={confirmation !== null} onOpenChange={(open) => { if (!open) setConfirmation(null); }} title={confirmation?.kind === "all" ? uiMessage("ui-message-58ecc2d52f73") : confirmation?.kind === "others" ? uiMessage("ui-message-9bc012bc4e30") : uiMessage("ui-message-a837af4cbdc4")}
        description={confirmation?.kind === "all" ? uiMessage("ui-message-a2c0c52a8ea2") : confirmation?.kind === "others" ? uiMessage("ui-message-0121a78bbffd") : confirmation?.kind === "device" ? uiMessage("security-device-end", { name: confirmation.session.device_label }) : undefined}
        confirmLabel={uiMessage("nav-sign-out")} destructive busy={busy} onConfirm={() => void confirm()}>
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </ConfirmDialog>
    </CardContent>
  </Card>;
}
