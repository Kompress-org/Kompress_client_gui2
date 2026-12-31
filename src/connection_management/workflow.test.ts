import test from "node:test";
import assert from "node:assert/strict";
import { createReachabilityCheck, createConnectionOpener, deviceSessionStatus, openSavedConnection, switchSavedConnection } from "./workflow.ts";
import { beginRequest, isSwitching, currentGeneration } from "./context.ts";
import type { Connection, ConnectReply } from "./api.ts";
import type { AuthSession } from "../shared/api/transport.ts";

const connection: Connection = { id: "office", name: "Office", endpoint: "https://office", server_id: "server", last_connected_at: null, remembered_username: null, managed: false };
const session: AuthSession = { user_id: "user", username: "accountant", role: "accountant", permissions_len: 0, timezone: "UTC", phone_country: "SK", server_id: "server", requires_security_setup: false, active_profile: null };

test("simultaneous startup requests share one native connection attempt and retry is fresh", async () => {
  let calls = 0;
  let release!: (reply: ConnectReply) => void;
  const connect = createConnectionOpener(() => { calls++; return new Promise(resolve => { release = resolve; }); });
  const first = connect();
  assert.equal(connect(), first);
  assert.equal(calls, 1);
  release({ state: "sign_in", connection, session_error: null });
  await first;
  const retry = connect();
  assert.notEqual(retry, first);
  assert.equal(calls, 2);
  release({ state: "choose" });
  await retry;
});

test("failed native startup attempts can be retried", async () => {
  const connect = createConnectionOpener(async () => { throw new Error("Storage unavailable"); });
  const first = connect();
  await assert.rejects(first, /Storage unavailable/);
  const retry = connect();
  assert.notEqual(retry, first);
  await assert.rejects(retry, /Storage unavailable/);
});

test("device expiry reads RFC 3339 timestamps with an inclusive expiration boundary", () => {
  assert.equal(deviceSessionStatus({ revoked: false, expires_at: "1970-01-01T00:01:40Z" }, 99_999), "active");
  assert.equal(deviceSessionStatus({ revoked: false, expires_at: "1970-01-01T01:01:40+01:00" }, 100_000), "expired");
  assert.equal(deviceSessionStatus({ revoked: false, expires_at: "1970-01-01T00:01:40.123456789Z" }, 100_000), "active");
  assert.equal(deviceSessionStatus({ revoked: true, expires_at: "1970-01-01T00:01:40Z" }, 1), "signed_out");
});
function fixture() {
  const state = { active: null as Connection | null, status: "", error: "", sessionError: "", identityChange: null as { connectionId: string; expected: string; actual: string; endpoint: string } | null, busy: false, chosen: false, session: null as AuthSession | null };
  const options = {
    view: {
      setActive: (active: Connection | null) => { state.active = active; },
      setStatus: (status: string, error = "") => { state.status = status; state.error = error; },
      setSessionError: (message: string) => { state.sessionError = message; },
      setIdentityChange: (change: typeof state.identityChange) => { state.identityChange = change; },
      setBusy: (busy: boolean) => { state.busy = busy; },
    },
    acceptSession: async (session: AuthSession) => { state.session = session; },
    choose: () => { state.chosen = true; },
    formatError: String,
  };
  return { state, options };
}

test("startup restores a remembered account without a separate test or login request", async () => {
  const { state, options } = fixture();
  let calls = 0;
  await openSavedConnection({ ...options, connect: async () => { calls++; return { state: "authenticated", connection, session }; } });
  assert.equal(calls, 1);
  assert.equal(state.active, connection);
  assert.equal(state.session, session);
  assert.equal(state.status, "ready");
  assert.equal(state.busy, false);
  assert.equal(state.chosen, false);
});

test("refresh can report a missing server without navigating away from sign-in", async () => {
  const { state, options } = fixture();
  await openSavedConnection({ ...options, choose: undefined, background: true, connect: async () => ({ state: "choose" }) });
  assert.equal(state.status, "choose");
  assert.equal(state.chosen, false);
  assert.equal(state.session, null);
  assert.equal(state.busy, false);
});

test("expired credentials keep the reachable server ready for manual sign-in and show the reason", async () => {
  const { state, options } = fixture();
  await openSavedConnection({ ...options, connect: async () => ({ state: "sign_in", connection, session_error: "Saved sign-in expired" }) });
  assert.equal(state.status, "ready");
  assert.equal(state.error, "");
  assert.equal(state.sessionError, "Saved sign-in expired");
  assert.equal(state.session, null);
});

test("background connection refresh restores saved sign-in without clearing the visible state", async () => {
  const { state, options } = fixture();
  state.active = connection;
  state.status = "ready";
  state.sessionError = "Previous attempt failed";
  let release!: (reply: ConnectReply) => void;
  const refreshing = openSavedConnection({
    ...options,
    background: true,
    connect: () => new Promise(resolve => { release = resolve; }),
  });
  assert.equal(state.busy, false);
  assert.equal(state.status, "ready");
  assert.equal(state.active, connection);
  assert.equal(state.sessionError, "Previous attempt failed");
  release({ state: "authenticated", connection, session });
  await refreshing;
  assert.equal(state.session, session);
  assert.equal(state.sessionError, "");
  assert.equal(state.status, "ready");
  assert.equal(state.busy, false);
});

test("unavailable saved servers stay selected and retry clears their previous failure", async () => {
  const { state, options } = fixture();
  await openSavedConnection({ ...options, connect: async () => ({ state: "unavailable", connection, message: "Certificate rejected" }) });
  assert.equal(state.status, "error");
  assert.equal(state.active, connection);
  assert.equal(state.error, "Certificate rejected");
  assert.equal(state.chosen, false);
  await openSavedConnection({ ...options, connect: async () => ({ state: "sign_in", connection, session_error: null }) });
  assert.equal(state.error, "");
  assert.equal(state.status, "ready");
});

test("changed server identity stays blocked until the user explicitly trusts it", async () => {
  const { state, options } = fixture();
  await openSavedConnection({ ...options, connect: async () => ({ state: "identity_changed", connection, expected: "old", actual: "new", endpoint: "https://office" }) });
  assert.equal(state.status, "error");
  assert.equal(state.active, connection);
  assert.deepEqual(state.identityChange, { connectionId: connection.id, expected: "old", actual: "new", endpoint: "https://office" });
  assert.match(state.error, /Saved credentials were not sent/);
  await openSavedConnection({ ...options, connect: async () => ({ state: "sign_in", connection, session_error: null }) });
  assert.equal(state.identityChange, null);
  assert.equal(state.status, "ready");
});

test("failed automatic discovery exposes the error without inventing a saved server", async () => {
  const { state, options } = fixture();
  await openSavedConnection({ ...options, connect: async () => ({ state: "unavailable", connection: null, message: "No local server found" }) });
  assert.equal(state.active, null);
  assert.equal(state.error, "No local server found");
  assert.equal(state.busy, false);
});

test("ambiguous selection opens the picker and storage failures are visible", async () => {
  const { state, options } = fixture();
  await openSavedConnection({ ...options, connect: async () => ({ state: "choose" }) });
  assert.equal(state.status, "choose");
  assert.equal(state.chosen, true);
  await openSavedConnection({ ...options, connect: async () => { throw new Error("Corrupt registry"); } });
  assert.match(state.error, /Corrupt registry/);
  assert.equal(state.busy, false);
});

test("late startup replies cannot overwrite a disposed UI context", async () => {
  const { state, options } = fixture();
  let release!: (reply: ConnectReply) => void;
  let active = true;
  const opening = openSavedConnection({ ...options, isCurrent: () => active, connect: () => new Promise(resolve => { release = resolve; }) });
  active = false;
  state.status = "new context";
  release({ state: "authenticated", connection, session });
  await opening;
  assert.equal(state.status, "new context");
  assert.equal(state.session, null);
});

function switchOptions() {
  const calls: string[] = [];
  return {
    calls,
    options: {
      check: async () => { calls.push("check"); },
      confirm: async () => { calls.push("confirm"); return true; },
      select: async () => { calls.push("select"); },
      discard: () => { calls.push("discard"); },
      reload: () => { calls.push("reload"); },
    },
  };
}

test("an unreachable destination never asks to discard or touches the current session", async () => {
  const { calls, options } = switchOptions();
  await assert.rejects(switchSavedConnection({ ...options, check: async () => { throw new Error("Offline"); } }), /Offline/);
  assert.deepEqual(calls, []);
  assert.equal(isSwitching(), false);
});

test("cancelling a verified destination keeps drafts and the current session", async () => {
  const { calls, options } = switchOptions();
  const generation = currentGeneration();
  assert.equal(await switchSavedConnection({ ...options, confirm: async () => false }), false);
  assert.deepEqual(calls, ["check"]);
  assert.equal(currentGeneration(), generation);
  assert.equal(isSwitching(), false);
});

test("native switching failure preserves drafts even after confirmation", async () => {
  const { calls, options } = switchOptions();
  await assert.rejects(switchSavedConnection({ ...options, select: async () => { throw new Error("Server identity changed"); } }), /identity changed/);
  assert.deepEqual(calls, ["check", "confirm"]);
  assert.equal(isSwitching(), false);
  const request = beginRequest(); request.check(); request.finish();
});

test("successful switching waits for old writes before selecting, discarding and reloading", async () => {
  const { calls, options } = switchOptions();
  const write = beginRequest();
  const switching = switchSavedConnection(options);
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(calls, ["check"]);
  write.finish();
  assert.equal(await switching, true);
  assert.deepEqual(calls, ["check", "confirm", "select", "discard", "reload"]);
  assert.equal(isSwitching(), true);
});

test("automatic reachability checks stop after failure until explicit reconnection succeeds", async () => {
  let ready = true;
  let offline = true;
  let calls = 0;
  const reports: unknown[] = [];
  const check = createReachabilityCheck({
    probe: async () => { calls++; if (offline) throw new Error("Server stopped"); },
    isCurrent: () => ready,
    report: (error) => { reports.push(error); ready = error === null; },
  });
  await check();
  assert.match(String(reports[0]), /Server stopped/);
  offline = false;
  await check();
  await check();
  assert.equal(calls, 1);
  ready = true;
  await check();
  assert.equal(calls, 2);
  assert.equal(reports[1], null);
});

test("reachability checks do not overlap or publish after leaving the connection", async () => {
  let current = true;
  let calls = 0;
  let release!: () => void;
  const reports: unknown[] = [];
  const check = createReachabilityCheck({
    probe: () => { calls++; return new Promise<void>(resolve => { release = resolve; }); },
    isCurrent: () => current,
    report: (error) => reports.push(error),
  });
  const pending = check();
  await check();
  assert.equal(calls, 1);
  current = false;
  release();
  await pending;
  assert.deepEqual(reports, []);
});
