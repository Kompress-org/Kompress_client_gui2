import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/layout/ConfirmDialog";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { formatLocalDateTime, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import { translateError } from "@/i18n";
import { connectionsApi as api, type DeviceSession } from "./api";
import { confirmLeaveUnsavedChanges } from "@/lib/unsaved";
import { twoFactor } from "@/features/two_factor/api";
import { deviceSessionStatus } from "./workflow";

type Confirmation = { kind: "all" } | { kind: "others" } | { kind: "device"; session: DeviceSession };

export function DevicesPanel() {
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
      if ((action.kind === "all" || (action.kind === "device" && action.session.current)) && !await confirmLeaveUnsavedChanges()) return;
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
  return <Card>
    <CardHeader><CardTitle>Signed-in devices</CardTitle><CardDescription>Your sign-ins on this server. Sign out a device you no longer use or recognize.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void run(async () => setSessions(await api.sessions()))}>Refresh devices</Button>
        <Button variant="outline" disabled={busy || !sessions?.some((session) => !session.current && deviceSessionStatus(session) === "active")} onClick={() => { setError(""); setConfirmation({ kind: "others" }); }}>Sign out my other devices</Button>
        <Button variant="destructive" disabled={busy || !sessions?.some((session) => deviceSessionStatus(session) === "active")} onClick={() => { setError(""); setConfirmation({ kind: "all" }); }}>Sign out all my devices</Button>
      </div>
      {!sessions && !error && <p role="status">Loading devices…</p>}
      {sessions?.length === 0 && <p className="text-sm text-muted-foreground">No signed-in devices.</p>}
      {!!sessions?.length && <Table>
        <TableHeader><TableRow><TableHead>Device</TableHead><TableHead>Last activity</TableHead><TableHead>Expires</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Action</span></TableHead></TableRow></TableHeader>
        <TableBody>{sessions.map((session) => <TableRow key={session.id}>
          <TableCell>{session.device_label}{session.current ? " (this device)" : ""}</TableCell>
          <TableCell>{formatLocalDateTime(session.last_activity_at_unix_seconds * 1000)}</TableCell>
          <TableCell>{formatLocalDateTime(session.expires_at_unix_seconds * 1000)}</TableCell>
          <TableCell>{{ signed_out: "Signed out", expired: "Expired", active: "Active" }[deviceSessionStatus(session)]}</TableCell>
          <TableCell><Button variant="outline" disabled={busy || deviceSessionStatus(session) !== "active"} onClick={() => { setError(""); setConfirmation({ kind: "device", session }); }}>Sign out</Button></TableCell>
        </TableRow>)}</TableBody>
      </Table>}
      <ConfirmDialog open={confirmation !== null} onOpenChange={(open) => { if (!open) setConfirmation(null); }} title={confirmation?.kind === "all" ? "Sign out all your devices?" : confirmation?.kind === "others" ? "Sign out your other devices?" : "Sign out this device?"}
        description={confirmation?.kind === "all" ? "This includes this device. You will need to sign in again." : confirmation?.kind === "others" ? "Your other devices will need to sign in again. This device stays signed in." : confirmation?.kind === "device" ? `End the sign-in on ${confirmation.session.device_label}?` : undefined}
        confirmLabel="Sign out" destructive busy={busy} onConfirm={() => void confirm()}>
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </ConfirmDialog>
    </CardContent>
  </Card>;
}
