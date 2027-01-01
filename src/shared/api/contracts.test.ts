import assert from "node:assert/strict";
import test from "node:test";
import type { Int64 } from "../utils/int64.ts";
import type { CommandContracts, CommandFailure } from "./generated/commands.ts";
import { commandPolicies, restricted } from "./generated/policies.ts";

// The type checker reads these lines, the test only runs them. A contract that changes makes one of them wrong.
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const same = <T extends true>(right: T) => right;
type Args<C extends keyof CommandContracts> = CommandContracts[C]["args"];
type Result<C extends keyof CommandContracts> = CommandContracts[C]["result"];

test("what a reviewed change is confirmed with has its exact type in both directions", () => {
  same<Same<Result<"get_table_deletion_plan">["tableId"], Int64>>(true);
  same<Same<Args<"delete_table">, { profileName: string; tableName: string; tableId: Int64; reviewToken: string }>>(true);
  same<Same<Args<"apply_posting_template">["reviewed"], Result<"preview_posting_template">["reviewed"]>>(true);
  same<Same<Args<"start_import_csv">["contract"], Result<"inspect_import_csv">["contract"]>>(true);
  same<Same<Args<"set_table_qr_input_config">["expectedTableRevision"], Result<"get_table_qr_input_config">["table_revision"]>>(true);
  same<Same<Args<"save_carry_rules">["expectedTableRevision"], Result<"get_carry_rules">["table_revision"]>>(true);
});

test("a command that previews first answers with the preview or with what it changed", () => {
  type Preview = Result<"preview_company_update">;
  same<Same<Extract<Result<"change_record_status">, { preview_token: string }>, Preview>>(true);
  same<Same<Exclude<Result<"change_record_status">, Preview>, Result<"record_status">>>(true);
  same<Same<Exclude<Result<"reopen_accounting_period">, Preview>, Result<"get_accounting_period">>>(true);
  same<Same<Result<"record_status">["ownerId"], Int64 | null>>(true);
});

test("free JSON is unknown, so nobody uses it unread", () => {
  same<Same<Args<"create_record">["data"], unknown>>(true);
  same<Same<Result<"get_table_structure">, unknown>>(true);
  same<Same<CommandFailure["code"], number | null>>(true);
});

test("a policy names only what differs from the strictest one", () => {
  assert.deepEqual(restricted, { repeat: "never", scope: "active", signIn: "renewed" });
  for (const [command, policy] of Object.entries(commandPolicies)) {
    for (const [part, value] of Object.entries(policy)) assert.notEqual(value, restricted[part as keyof typeof restricted], command);
  }
  // Each of these may be refused, previewed or done twice. None of them is ever repeated by the app.
  for (const command of ["delete_table", "delete_profile", "start_import_csv", "apply_posting_template", "update_record", "change_record_status",
    "set_table_qr_input_config", "save_carry_rules", "connect_allow", "connect_press", "reopen_accounting_period"] as const) {
    assert.equal("repeat" in commandPolicies[command], false, command);
  }
});
