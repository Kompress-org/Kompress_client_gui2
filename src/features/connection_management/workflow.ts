import type { AuthSession } from "../../api/tauri.ts";
import type { Connection, ConnectReply, DeviceSession } from "./api.ts";
import { beginSwitch, commitSwitch } from "./context.ts";

type ConnectionView = {
  setActive: (connection: Connection | null) => void;
  setStatus: (status: "connecting" | "ready" | "error" | "choose", message?: string) => void;
  setSessionError: (message: string) => void;
  setIdentityChange: (change: { connectionId: string; expected: string; actual: string; endpoint: string } | null) => void;
  setBusy: (busy: boolean) => void;
};

export function createConnectionOpener(connect: () => Promise<ConnectReply>) {
  let pending: Promise<ConnectReply> | null = null;
  return () => {
    if (!pending) pending = connect().finally(() => { pending = null; });
    return pending;
  };
}

export function deviceSessionStatus(session: Pick<DeviceSession, "revoked" | "expires_at_unix_seconds">, now = Date.now()): "signed_out" | "expired" | "active" {
  return session.revoked ? "signed_out" : session.expires_at_unix_seconds * 1000 <= now ? "expired" : "active";
}

export async function openSavedConnection(options: {
  connect: () => Promise<ConnectReply>;
  view: ConnectionView;
  acceptSession: (session: AuthSession) => Promise<void>;
  choose?: () => void;
  formatError: (error: unknown) => string;
  isCurrent?: () => boolean;
  background?: boolean;
}) {
  const { view, connect, acceptSession, choose, formatError, isCurrent = () => true, background = false } = options;
  if (!background) {
    view.setBusy(true);
    view.setStatus("connecting");
    view.setSessionError("");
    view.setIdentityChange(null);
  }
  try {
    const reply = await connect();
    if (!isCurrent()) return;
    view.setIdentityChange(null);
    view.setActive(reply.state === "choose" ? null : reply.connection);
    if (reply.state === "choose") {
      view.setStatus("choose");
      choose?.();
    } else if (reply.state === "unavailable") {
      view.setStatus("error", formatError(reply.message));
    } else if (reply.state === "identity_changed") {
      view.setIdentityChange({ connectionId: reply.connection.id, expected: reply.expected, actual: reply.actual, endpoint: reply.endpoint });
      view.setStatus("error", formatError(reply.connection.managed
        ? "The server at this address no longer matches the saved server. Ask your administrator to verify it. Saved credentials were not sent."
        : "The server at this address no longer matches the one you connected to before. Saved credentials were not sent."));
    } else {
      view.setStatus("ready");
      if (reply.state === "sign_in") view.setSessionError(reply.session_error ? formatError(reply.session_error) : "");
      else {
        view.setSessionError("");
        try { await acceptSession(reply.session); }
        catch (error) { if (isCurrent()) view.setSessionError(formatError(error)); }
      }
    }
  } catch (error) {
    if (isCurrent()) view.setStatus("error", formatError(error));
  } finally {
    if (!background && isCurrent()) view.setBusy(false);
  }
}

export async function switchSavedConnection(options: {
  check: () => Promise<void>;
  confirm: () => Promise<boolean>;
  select: () => Promise<unknown>;
  discard: () => void;
  reload: () => void | Promise<void>;
}) {
  await options.check();
  const finish = await beginSwitch();
  let selected = false;
  try {
    if (!await options.confirm()) { finish(); return false; }
    await options.select();
    selected = true;
    commitSwitch();
    try { options.discard(); }
    finally { await options.reload(); }
    return true;
  } catch (error) { if (!selected) finish(); throw error; }
}

export function createReachabilityCheck(options: {
  probe: () => Promise<void>;
  isCurrent: () => boolean;
  report: (error: unknown | null) => void;
}) {
  let pending = false;
  return async () => {
    if (pending || !options.isCurrent()) return;
    pending = true;
    try {
      await options.probe();
      if (options.isCurrent()) options.report(null);
    } catch (error) {
      if (options.isCurrent()) options.report(error);
    } finally { pending = false; }
  };
}
