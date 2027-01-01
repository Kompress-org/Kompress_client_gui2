import { commandPolicies, restricted, type CommandName, type Policy } from "../shared/api/generated/policies.ts";

/** What the registry in `src-tauri/src/commands/registry.rs` declares for a command. A name that is not there gets the strictest policy. */
export function commandPolicy(command: string): Policy {
  return Object.hasOwn(commandPolicies, command) ? { ...restricted, ...commandPolicies[command as CommandName] } : restricted;
}

export function isReadCommand(command: string): boolean {
  return commandPolicy(command).repeat !== "never";
}

export const ConnectionErrorCode = { InvalidArgument: 3, DeadlineExceeded: 4, NotFound: 5, PermissionDenied: 7, FailedPrecondition: 9, Aborted: 10, Unavailable: 14, Unauthenticated: 16 } as const;
export type ConnectionErrorCode = typeof ConnectionErrorCode[keyof typeof ConnectionErrorCode];

export function grpcErrorCode(error: unknown): ConnectionErrorCode | null {
  let value = error;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== "grpc") return null;
  switch (record.code) {
    case ConnectionErrorCode.Aborted:
    case ConnectionErrorCode.DeadlineExceeded:
    case ConnectionErrorCode.FailedPrecondition:
    case ConnectionErrorCode.InvalidArgument:
    case ConnectionErrorCode.NotFound:
    case ConnectionErrorCode.PermissionDenied:
    case ConnectionErrorCode.Unavailable:
    case ConnectionErrorCode.Unauthenticated:
      return record.code;
    default:
      return null;
  }
}

let waitingRequests = 0;
const listeners = new Set<() => void>();
export function isConnectionRecovering(): boolean { return waitingRequests > 0; }
export function subscribeConnectionRecovery(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function reportWaiting(waiting: boolean) {
  const previous = isConnectionRecovering();
  waitingRequests += waiting ? 1 : -1;
  if (previous !== isConnectionRecovering()) for (const listener of listeners) listener();
}

// Reads carry no client deadline, so a timeout means the server gave up on the query and
// repeating it cannot help. Session calls do carry one, which is how a silent network shows up.
function retriesAfter(command: string, code: ConnectionErrorCode | null) {
  const { repeat } = commandPolicy(command);
  if (repeat === "never") return false;
  return code === ConnectionErrorCode.Unavailable || (code === ConnectionErrorCode.DeadlineExceeded && repeat === "session");
}

export async function retryReadCommand<T>(command: string, execute: () => Promise<T>, options: {
  checkCurrent: () => void;
  hold?: { active: () => boolean; wait: () => Promise<void> };
  wait?: (milliseconds: number) => Promise<void>;
  reportWaiting?: (waiting: boolean) => void;
}): Promise<T> {
  const wait = options.wait ?? ((milliseconds) => new Promise<void>(resolve => setTimeout(resolve, milliseconds)));
  const report = options.reportWaiting ?? reportWaiting;
  let waiting = false;
  let delay = 1_000;
  try {
    while (true) {
      options.checkCurrent();
      if (options.hold?.active()) {
        await options.hold.wait();
        options.checkCurrent();
      }
      try {
        const result = await execute();
        options.checkCurrent();
        return result;
      } catch (error) {
        options.checkCurrent();
        if (options.hold?.active()) continue;
        if (!retriesAfter(command, grpcErrorCode(error))) throw error;
        if (!waiting) { waiting = true; report(true); }
        await wait(delay);
        delay = Math.min(delay * 2, 5_000);
      }
    }
  } finally {
    if (waiting) report(false);
  }
}

export const OUTAGE_LOCK_AFTER_MS = 60_000;
const OUTAGE_PROBE_EVERY_MS = 5_000;
export type ConnectionLock = "none" | "waiting" | "sign-in";

export function createOutageMonitor(options: {
  /** Resolves true when the session is usable, false when it is gone; rejects while unreachable. */
  probe: () => Promise<boolean>;
  isActive: () => boolean;
  now?: () => number;
  wait?: (milliseconds: number) => Promise<void>;
}) {
  const now = options.now ?? Date.now;
  const wait = options.wait ?? ((milliseconds) => new Promise<void>(resolve => setTimeout(resolve, milliseconds)));
  const listeners = new Set<() => void>();
  let holders: Array<() => void> = [];
  let lock: ConnectionLock = "none";
  let since: number | null = null;
  let run = 0;

  function setLock(next: ConnectionLock) {
    if (next === lock) return;
    lock = next;
    for (const listener of listeners) listener();
  }
  function restore() {
    run += 1;
    since = null;
    setLock("none");
    const released = holders;
    holders = [];
    for (const release of released) release();
  }
  function requireSignIn() {
    run += 1;
    since ??= now();
    setLock("sign-in");
  }
  async function watch(current: number) {
    while (current === run) {
      await wait(OUTAGE_PROBE_EVERY_MS);
      if (current !== run) return;
      if (!options.isActive()) { restore(); return; }
      try {
        const usable = await options.probe();
        if (current !== run) return;
        if (usable) restore();
        else requireSignIn();
      } catch {
        if (current === run && since !== null && now() - since >= OUTAGE_LOCK_AFTER_MS) setLock("waiting");
      }
    }
  }

  return {
    report() {
      if (since !== null || !options.isActive()) return;
      since = now();
      void watch(++run);
    },
    restore,
    requireSignIn,
    active: () => since !== null,
    lock: () => lock,
    signInRequired: () => lock === "sign-in",
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Reads wait here while the session is gone, so they resume instead of failing behind the sign-in. */
    async holdWhileSigningIn() {
      while (lock === "sign-in") await new Promise<void>(resolve => { holders.push(resolve); });
    },
  };
}
