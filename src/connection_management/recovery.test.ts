import assert from "node:assert/strict";
import test from "node:test";
import { commandPolicies, restricted } from "../shared/api/generated/policies.ts";
import { commandPolicy, ConnectionErrorCode, createOutageMonitor, grpcErrorCode, isConnectionRecovering, isReadCommand, OUTAGE_LOCK_AFTER_MS, retryReadCommand, subscribeConnectionRecovery } from "./recovery.ts";

const unavailable = JSON.stringify({ kind: "grpc", code: ConnectionErrorCode.Unavailable, message: "Server stopped" });
const options = { checkCurrent() {}, wait: async () => {}, reportWaiting() {} };

test("connection errors use structured status codes rather than display messages", () => {
  assert.equal(grpcErrorCode(unavailable), ConnectionErrorCode.Unavailable);
  assert.equal(grpcErrorCode({ kind: "grpc", code: ConnectionErrorCode.DeadlineExceeded }), ConnectionErrorCode.DeadlineExceeded);
  assert.equal(grpcErrorCode({ kind: "grpc", code: ConnectionErrorCode.FailedPrecondition }), ConnectionErrorCode.FailedPrecondition);
  for (const value of [null, "Server temporarily unavailable", { kind: "grpc", code: "14" }, { kind: "other", code: 14 }, { code: 14 }]) {
    assert.equal(grpcErrorCode(value), null);
  }
});

test("failed reads stay pending through an outage and resume with the original request", async () => {
  let calls = 0;
  const delays: number[] = [];
  const reports: boolean[] = [];
  const result = { data: { id: "42", total: "10.50" } };
  assert.equal(await retryReadCommand("get_record", async () => {
    if (++calls <= 6) throw unavailable;
    return result;
  }, { ...options, wait: async delay => { delays.push(delay); }, reportWaiting: waiting => { reports.push(waiting); } }), result);
  assert.equal(calls, 7);
  assert.deepEqual(delays, [1_000, 2_000, 4_000, 5_000, 5_000, 5_000]);
  assert.deepEqual(reports, [true, false]);
});

test("a query the server timed out is not repeated, but a timed out session call is", async () => {
  const timeout = { kind: "grpc", code: ConnectionErrorCode.DeadlineExceeded };
  let reads = 0;
  await assert.rejects(retryReadCommand("execute_report_dataset", async () => { reads++; throw timeout; }, options), error => error === timeout);
  assert.equal(reads, 1);
  let sessions = 0;
  assert.equal(await retryReadCommand("recover_session", async () => {
    if (++sessions === 1) throw timeout;
    return "session";
  }, options), "session");
});

test("successful requests do not show a reconnecting notice", async () => {
  const reports: boolean[] = [];
  assert.equal(await retryReadCommand("get_record", async () => "row", { ...options, reportWaiting: waiting => { reports.push(waiting); } }), "row");
  assert.deepEqual(reports, []);
});

test("only reading stored output is retryable for document issue and archive operations", () => {
  assert.equal(isReadCommand("get_document_output"), true);
  assert.equal(isReadCommand("change_document_state"), false);
  assert.equal(isReadCommand("legal_archive_store_document"), false);
});

test("inbox reads can resume after an outage without repeating a receive", () => {
  assert.ok(isReadCommand("einvoicing_list_received"));
  assert.ok(isReadCommand("einvoicing_get_received"));
  assert.ok(!isReadCommand("einvoicing_receive"));
});

test("reviewed operations are never repeated by the connection, their previews can be", async () => {
  // A deletion, an import and a posting belong to one decision. Only the person repeats it.
  for (const command of ["delete_table", "delete_document_template", "preview_import_csv", "start_import_csv", "apply_posting_template",
    "change_record_status", "set_record_version_policy"]) {
    assert.equal(isReadCommand(command), false, command);
  }
  assert.equal(isReadCommand("get_import_progress"), true);
});

test("the registry decides which commands are read again", () => {
  const repeated = Object.keys(commandPolicies).filter(isReadCommand);
  assert.ok(repeated.length > 100);
  assert.deepEqual(repeated.filter(command => /^(create|delete|save|set|apply|import|start|change|remove|write|restore_report)_/.test(command)), []);
  assert.equal(commandPolicy("recover_session").repeat, "session");
  assert.equal(commandPolicy("logout").signIn, "own");
});

test("a command nobody registered gets the strictest policy, also under the name of an object member", () => {
  assert.deepEqual(restricted, { repeat: "never", scope: "active", signIn: "renewed" });
  for (const command of ["new_command", "toString", "constructor", "__proto__"]) assert.deepEqual(commandPolicy(command), restricted, command);
});

test("writes and unknown commands are never replayed after an interrupted response", async () => {
  for (const command of ["create_record", "update_record", "delete_record", "apply_posting_template", "restore_report_draft", "einvoicing_issue_outgoing", "einvoicing_mark_sent", "new_command"]) {
    let calls = 0;
    assert.equal(isReadCommand(command), false);
    await assert.rejects(retryReadCommand(command, async () => { calls++; throw unavailable; }, options), error => error === unavailable);
    assert.equal(calls, 1);
  }
});

test("authentication and business errors leave the retry loop immediately", async () => {
  for (const error of [{ kind: "grpc", code: 16 }, { kind: "grpc", code: 7 }, { kind: "grpc", code: 3 }, { kind: "grpc", code: 9 }, { kind: "grpc", code: 10 }, "Invalid settings"]) {
    let calls = 0;
    await assert.rejects(retryReadCommand("get_record", async () => { calls++; throw error; }, options), cause => cause === error);
    assert.equal(calls, 1);
  }
});

test("sign-out or a connection change cancels waiting reads before another native request", async () => {
  let current = true;
  let calls = 0;
  const reports: boolean[] = [];
  await assert.rejects(retryReadCommand("get_record", async () => { calls++; throw unavailable; }, {
    checkCurrent() { if (!current) throw new Error("Previous connection"); },
    wait: async () => { current = false; },
    reportWaiting: waiting => { reports.push(waiting); },
  }), /Previous connection/);
  assert.equal(calls, 1);
  assert.deepEqual(reports, [true, false]);
});

test("a late successful response cannot resume a previous connection", async () => {
  let current = true;
  await assert.rejects(retryReadCommand("get_record", async () => { current = false; return "old row"; }, {
    ...options, checkCurrent() { if (!current) throw new Error("Previous connection"); },
  }), /Previous connection/);
});

test("a terminal failure after an outage clears the reconnecting notice", async () => {
  let calls = 0;
  const reports: boolean[] = [];
  const denied = { kind: "grpc", code: 7 };
  await assert.rejects(retryReadCommand("get_record", async () => { throw ++calls === 1 ? unavailable : denied; }, {
    ...options, reportWaiting: waiting => { reports.push(waiting); },
  }), error => error === denied);
  assert.deepEqual(reports, [true, false]);
});

test("the reconnecting notice stays visible until every interrupted read finishes", async () => {
  const reports: boolean[] = [];
  const unsubscribe = subscribeConnectionRecovery(() => { reports.push(isConnectionRecovering()); });
  const releases: Array<() => void> = [];
  const requests = ["get_record", "get_table_catalog"].map(command => {
    let calls = 0;
    return retryReadCommand(command, async () => {
      if (++calls === 1) throw unavailable;
      return command;
    }, { checkCurrent() {}, wait: () => new Promise(resolve => { releases.push(resolve); }) });
  });
  try {
    await Promise.resolve();
    assert.equal(isConnectionRecovering(), true);
    assert.deepEqual(reports, [true]);
    releases[0]();
    await requests[0];
    assert.equal(isConnectionRecovering(), true);
    releases[1]();
    await requests[1];
    assert.equal(isConnectionRecovering(), false);
    assert.deepEqual(reports, [true, false]);
  } finally {
    for (const release of releases) release();
    await Promise.allSettled(requests);
    unsubscribe();
  }
});

function outage(probe: () => Promise<boolean>) {
  let time = 0;
  let tick = () => {};
  const monitor = createOutageMonitor({
    probe, isActive: () => true, now: () => time,
    wait: milliseconds => new Promise<void>(resolve => { time += milliseconds; tick = resolve; }),
  });
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  return { monitor, advance: async () => { tick(); await flush(); } };
}

test("a short outage never locks the app", async () => {
  let up = false;
  const { monitor, advance } = outage(async () => { if (!up) throw unavailable; return true; });
  monitor.report();
  assert.equal(monitor.active(), true);
  await advance();
  assert.equal(monitor.lock(), "none");
  up = true;
  await advance();
  assert.equal(monitor.active(), false);
  assert.equal(monitor.lock(), "none");
});

test("a long outage locks the app until the server answers", async () => {
  let up = false;
  const { monitor, advance } = outage(async () => { if (!up) throw unavailable; return true; });
  monitor.report();
  for (let elapsed = 0; elapsed < OUTAGE_LOCK_AFTER_MS; elapsed += 5_000) await advance();
  assert.equal(monitor.lock(), "waiting");
  up = true;
  await advance();
  assert.equal(monitor.lock(), "none");
});

test("a session lost during an outage asks for sign-in and stops probing", async () => {
  let probes = 0;
  const { monitor, advance } = outage(async () => { probes++; return false; });
  monitor.report();
  await advance();
  assert.equal(monitor.lock(), "sign-in");
  await advance();
  assert.equal(probes, 1);
});

test("reads wait through sign-in and resume with the original request", async () => {
  const { monitor } = outage(async () => true);
  monitor.requireSignIn();
  let calls = 0;
  const hold = { active: monitor.signInRequired, wait: monitor.holdWhileSigningIn };
  const read = retryReadCommand("get_record", async () => { calls++; return "row"; }, { ...options, hold });
  await Promise.resolve();
  assert.equal(calls, 0);
  monitor.restore();
  assert.equal(await read, "row");
  assert.equal(calls, 1);
});

test("a read that fails while signing in waits instead of surfacing the error", async () => {
  const { monitor } = outage(async () => true);
  let calls = 0;
  const hold = { active: monitor.signInRequired, wait: monitor.holdWhileSigningIn };
  const read = retryReadCommand("get_record", async () => {
    if (++calls > 1) return "row";
    monitor.requireSignIn();
    throw "not connected";
  }, { ...options, hold });
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(monitor.signInRequired(), true);
  monitor.restore();
  assert.equal(await read, "row");
  assert.equal(calls, 2);
});

test("an aborted issue requires review and never retries the write", async () => {
  const conflict = JSON.stringify({ kind: "grpc", code: 10 });
  assert.equal(grpcErrorCode(conflict), ConnectionErrorCode.Aborted);
  let attempts = 0;
  await assert.rejects(retryReadCommand("change_document_state", async () => {
    attempts += 1;
    throw conflict;
  }, options), (error) => error === conflict);
  assert.equal(attempts, 1);
});
