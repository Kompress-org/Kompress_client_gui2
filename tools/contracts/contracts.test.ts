import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { untypedArguments, untypedResults } from "../../src/shared/api/generated/coverage.ts";
import { commandPolicies } from "../../src/shared/api/generated/policies.ts";
import { defaultRoot, DESKTOP, generate, leftover, OUTPUT } from "./generate.ts";
import { readRegistry, RESTRICTED } from "./registry.ts";

const AGAIN = "Run `yarn contracts` and commit what it writes, see tools/contracts/README.md.";

test("the checked-in contracts are the ones of the Rust sources", () => {
  const { files } = generate(defaultRoot());
  assert.deepEqual(leftover(files), [], AGAIN);
  for (const [path, text] of files) assert.ok(readFileSync(join(OUTPUT, path), "utf8") === text, `${path} is out of date. ${AGAIN}`);
});

test("the registry and the generated policies say the same for every command", () => {
  const file = "src-tauri/src/commands/registry.rs";
  const registered = readRegistry(readFileSync(join(DESKTOP, file), "utf8"), file);
  assert.ok(registered.length > 400);
  assert.deepEqual(registered.map(({ name }) => name), Object.keys(commandPolicies));
  for (const { name, policy } of registered) assert.deepEqual({ ...RESTRICTED, ...commandPolicies[name as keyof typeof commandPolicies] }, policy, name);
});

test("the page calls only commands of the registry", () => {
  // `call` and `invoke` of the transport are checked by their type. The few direct calls of Tauri are not.
  const found = new Set<string>();
  for (const path of readdirSync(join(DESKTOP, "src"), { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(path) || /\.test\.tsx?$/.test(path)) continue;
    const source = readFileSync(join(DESKTOP, "src", path), "utf8");
    for (const [, name] of source.matchAll(/\b(?:call|\w*[iI]nvoke)(?:<[^()]*>)?\(\s*"(\w+)"/g)) found.add(name);
  }
  assert.ok(found.size > 300);
  assert.deepEqual([...found].filter((name) => !Object.hasOwn(commandPolicies, name)), []);
});

test("the contracts get no new free JSON", () => {
  // Lower these when a command gets its type. Nothing new may come without one.
  assert.ok(untypedResults.length <= 48, "Give the result a type, for a message `Wire<api::…>`.");
  assert.ok(untypedArguments.length <= 13, "Give the argument a type, for a message `Wire<api::…>`.");
});

const made: string[] = [];
after(() => { for (const path of made) rmSync(path, { recursive: true }); });

/** The contracts of a small checkout with these commands. */
function contracts(commands: string, registry: string, rounded: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "contracts-"));
  made.push(root);
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write("kompress-app/src/lib.rs", "");
  write("common/src/lib.rs", `pub mod proto { pub mod kompress { pub mod demo {
    #[derive(serde::Serialize, serde::Deserialize)]
    #[derive(Clone, PartialEq, ::prost::Message)]
    pub struct Row {
        #[prost(int64, tag = "1")]
        pub id: i64,
        #[prost(int64, optional, tag = "2")]
        pub parent_id: ::core::option::Option<i64>,
        #[prost(enumeration = "Kind", tag = "3")]
        pub kind: i32,
        #[prost(int32, tag = "4")]
        pub position: i32,
        #[prost(map = "string, int64", tag = "5")]
        pub links: ::std::collections::HashMap<::prost::alloc::string::String, i64>,
        #[prost(oneof = "row::Content", tags = "6, 7")]
        pub content: ::core::option::Option<row::Content>,
    }
    pub mod row {
        #[derive(serde::Serialize, serde::Deserialize)]
        #[derive(Clone, PartialEq, ::prost::Oneof)]
        pub enum Content {
            #[prost(string, tag = "6")]
            Text(::prost::alloc::string::String),
            #[prost(int64, tag = "7")]
            Amount(i64),
        }
    }
    #[derive(Clone, Copy, Debug, PartialEq, Eq, ::prost::Enumeration)]
    #[repr(i32)]
    pub enum Kind { Unspecified = 0, Draft = 1 }
  } } }`);
  write("desktop/src-tauri/src/lib.rs", `mod wire { pub struct Wire<T>(pub T); pub struct Number<E>(pub E); }
  mod commands {
    use common::proto::kompress::demo;
    use crate::wire::{Number, Wire};
    use serde::{Deserialize, Serialize};
    mod errors {
        #[derive(Serialize)]
        pub struct CommandError { message_key: Option<String> }
    }
    ${commands}
  }`);
  write("desktop/src-tauri/src/commands/registry.rs", `registry! { ${registry} }`);
  return generate(root, { desktop: join(root, "desktop"), rounded }).files;
}

const command = (signature: string) => `#[tauri::command]\npub async fn ${signature} { todo!() }`;

test("every 64-bit integer of a message is decimal text, smaller numbers and states stay numbers", () => {
  const files = contracts(command("get_row(state: tauri::State<'_, AppState>, row_id: Wire<i64>) -> Result<Wire<demo::Row>, String>"), "commands::get_row: read;");
  assert.ok(files.get("commands.ts")!.includes("  get_row: { args: { rowId: Int64 }; result: proto_demo.Row };\n"));
  const messages = files.get("types/proto/demo.ts")!;
  assert.ok(messages.includes("export const Kind = { Unspecified: 0, Draft: 1 } as const;\n"));
  assert.ok(messages.includes(`export type Row = {
  id: Int64;
  parent_id: Int64 | null;
  kind: Kind;
  position: number;
  links: Record<string, Int64>;
  content: RowContent | null;
};
`));
  assert.ok(messages.includes("export type RowContent = { Text: string } | { Amount: Int64 };\n"));
});

test("a type of ours keeps identities, enums and the two answers of a reviewed change apart", () => {
  const files = contracts(`#[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct Status { row_id: Wire<i64>, older_id: Wire<Option<i64>>, lock_kind: Number<demo::Kind> }
    #[derive(Serialize)]
    pub struct Preview { preview_token: String }
    #[derive(Serialize)]
    #[serde(untagged)]
    pub enum Reviewable<T> { Preview(Preview), Done(T) }
    ${command("change_status() -> Result<Reviewable<Status>, String>")}`, "commands::change_status;");
  assert.ok(files.get("commands.ts")!.includes("change_status: { args: undefined; result: desktop_root.Preview | desktop_root.Status };"));
  assert.ok(files.get("types/desktop/root.ts")!.includes(`export type Status = {
  rowId: Int64;
  olderId: Int64 | null;
  lockKind: proto_demo.Kind;
};
`));
});

test("a 64-bit integer outside of Wire stops the generator unless it is listed with a reason", () => {
  const count = command("count_rows() -> Result<i64, String>");
  assert.throws(() => contracts(count, "commands::count_rows: read;"), /count_rows sends i64 as a JavaScript number/);
  assert.throws(() => contracts(command("get_row() -> Result<demo::Row, String>"), "commands::get_row: read;"), /Row sends i64 as a JavaScript number/);
  const files = contracts(count, "commands::count_rows: read;", { count_rows: "How many rows there are." });
  assert.ok(files.get("commands.ts")!.includes("count_rows: { args: undefined; result: number };"));
  assert.throws(() => contracts(command("nothing() -> Result<(), String>"), "commands::nothing;", { count_rows: "It is gone." }), /do not cross any more: count_rows/);
});

test("what Rust reads may leave out more than what it writes", () => {
  const files = contracts(`#[derive(Serialize, Deserialize)]
    #[serde(rename_all = "camelCase", tag = "state")]
    pub enum Step { NotReady, HasRows { first_row: Option<u32>, #[serde(default)] note: String } }
    ${command("next_step(step: Option<Step>) -> Result<Step, String>")}`, "commands::next_step;");
  assert.ok(files.get("commands.ts")!.includes("next_step: { args: { step?: desktop_root.StepInput | null }; result: desktop_root.Step };"));
  const types = files.get("types/desktop/root.ts")!;
  assert.ok(types.includes(`export type Step = { state: "notReady" } | {\n  state: "hasRows";\n  first_row: number | null;\n  note: string;\n};`));
  assert.ok(types.includes(`export type StepInput = { state: "notReady" } | {\n  state: "hasRows";\n  first_row?: number | null;\n  note?: string;\n};`));
});

test("free JSON is unknown and named, never any", () => {
  const files = contracts(command("get_all(filter: serde_json::Value) -> Result<serde_json::Value, String>"), "commands::get_all: read;");
  assert.ok(files.get("commands.ts")!.includes("get_all: { args: { filter: unknown }; result: unknown };"));
  assert.equal(files.get("coverage.ts")!.match(/"get_all"/g)?.length, 2);
  for (const [path, text] of generate(defaultRoot()).files) assert.doesNotMatch(text, /\bany\b(?!")/, path);
});

test("a type nobody describes stops the generator instead of becoming unknown", () => {
  assert.throws(() => contracts(command("get_all() -> Result<other::Thing, String>"), "commands::get_all;"), /nobody says how other::Thing crosses/);
  assert.throws(() => contracts(`pub struct Silent { name: String }\n${command("get_all() -> Result<Silent, String>")}`, "commands::get_all;"), /Silent has no Serialize/);
  assert.throws(() => contracts(`pub struct Own { name: String }\nimpl Serialize for Own { }\n${command("get_all() -> Result<Own, String>")}`, "commands::get_all;"), /writes its own Serialize/);
});

test("a command that says nothing gets the strictest policy, every other word is checked", () => {
  const read = (body: string) => readRegistry(`registry! { ${body} }`, "registry.rs");
  assert.deepEqual(read("a::save_row; #[cfg(feature = \"shop\")] a::step as show_step: read, any_profile, unheld;"), [
    { name: "save_row", path: ["a", "save_row"], feature: null, policy: { repeat: "never", scope: "active", signIn: "renewed" } },
    { name: "show_step", path: ["a", "step"], feature: "shop", policy: { repeat: "read", scope: "any", signIn: "unheld" } },
  ]);
  assert.throws(() => read("a::get_row: reads;"), /the policy reads is unknown/);
  assert.throws(() => read("a::get_row: read, session_read;"), /declares repeat twice/);
  assert.throws(() => read("a::get_row; b::get_row: read;"), /registered twice/);
});

test("the registry names a command as the page calls it", () => {
  const renamed = "#[tauri::command(rename = \"show_step\")]\npub fn step() -> u32 { 1 }";
  assert.ok(contracts(renamed, "commands::step as show_step;").get("policies.ts")!.includes("  show_step: {},\n"));
  assert.throws(() => contracts(renamed, "commands::step;"), /is called show_step, the registry says step/);
  assert.throws(() => contracts("pub fn step() -> u32 { 1 }", "commands::step;"), /is registered but is no command/);
  assert.throws(() => contracts("", "commands::step;"), /is registered but not found/);
});
