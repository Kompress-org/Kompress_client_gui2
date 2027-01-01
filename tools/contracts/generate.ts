/**
 * Writes the TypeScript contracts of the bridge from its Rust sources. It reads text only: it
 * compiles nothing, needs no packages and changes nothing but the files in `src/shared/api/generated`.
 *
 *     yarn contracts                          inside a Kompress checkout, next to `common`
 *     yarn contracts --root ../other-checkout
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { alias, Contracts, type CommandContract } from "./contracts.ts";
import { Workspace } from "./crates.ts";
import { ROUNDED_NUMBERS } from "./outside.ts";
import { readRegistry, RESTRICTED, type Policy, type Registered } from "./registry.ts";

export const DESKTOP = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const OUTPUT = join(DESKTOP, "src/shared/api/generated");
/** The Kompress checkout with `common` and `kompress-app`. The desktop is a submodule of it. */
export const defaultRoot = () => resolve(process.env.KOMPRESS_ROOT ?? join(DESKTOP, ".."));

/** The type of an error that says more than a text. */
const FAILURE = ["commands", "errors", "CommandError"];
const HEADER = "// Written by `yarn contracts` from the Rust sources. Change those, never this file.\n";

export type Report = { commands: Registered[]; rounded: string[] };

/** Every generated file by its path in the output directory. The options are for tests. */
export function generate(root: string, { desktop = DESKTOP, rounded = ROUNDED_NUMBERS } = {}): { files: Map<string, string>; report: Report } {
  for (const crate of ["common", "kompress-app"]) {
    if (!existsSync(join(root, crate, "src/lib.rs"))) throw new Error(`${root} is no Kompress checkout, ${crate} is missing. Pass --root or KOMPRESS_ROOT.`);
  }
  const file = "src-tauri/src/commands/registry.rs";
  const commands = readRegistry(readFileSync(join(desktop, file), "utf8"), file);
  const contracts = new Contracts(new Workspace(desktop, root), rounded);
  // All of them at once, so one change of a type does not take a run for each command.
  const failures = new Set<string>();
  for (const command of commands) {
    try { contracts.add(command.name, command.path); } catch (error) { failures.add(error instanceof RangeError ? `${command.name}: ${error.message}` : (error as Error).message); }
  }
  const failure = contracts.fail(FAILURE);
  const unused = Object.keys(rounded).filter((owner) => !contracts.rounded.has(owner));
  if (!failures.size && unused.length) failures.add(`outside.ts lets numbers through that do not cross any more: ${unused.join(", ")}`);
  if (failures.size) throw new Error(`The contracts cannot be written:\n  ${[...failures].join("\n  ")}`);

  // First, because it also settles the names the commands use.
  const types = contracts.files();
  const files = new Map<string, string>([
    ["policies.ts", policies(commands)],
    ["commands.ts", commandTypes([...contracts.commands.values()], failure)],
    ["coverage.ts", coverage([...contracts.commands.values()])],
  ]);
  for (const [name, { declarations, used }] of types) {
    files.set(`types/${name}.ts`, HEADER + imports(used.files, used.int64, "../", "../../../../utils/int64.ts") + declarations.map(({ name, text }) => {
      if (!text.startsWith("numbers:")) return `\nexport type ${name} = ${text};\n`;
      return `\nexport const ${name} = ${text.slice("numbers:".length)} as const;\nexport type ${name} = (typeof ${name})[keyof typeof ${name}];\n`;
    }).join(""));
  }
  for (const [path, text] of files) if (text.includes("~")) throw new Error(`${path} has a type without its name`);
  return { files, report: { commands, rounded: [...contracts.rounded].sort() } };
}

function imports(files: Set<string>, int64: boolean, types: string, utils: string) {
  return (int64 ? `import type { Int64 } from "${utils}";\n` : "")
    + [...files].sort().map((file) => `import type * as ${alias(file)} from "${types}${file}.ts";\n`).join("");
}

/** The policies that differ from the strictest one. Everything else is a command without a word. */
function policies(commands: Registered[]) {
  const entry = ({ name, policy }: Registered) => {
    const parts = (Object.keys(policy) as (keyof Policy)[]).filter((part) => policy[part] !== RESTRICTED[part]);
    return `  ${name}: {${parts.length ? ` ${parts.map((part) => `${part}: "${policy[part]}"`).join(", ")} ` : ""}},\n`;
  };
  return `${HEADER}
export type Policy = { repeat: "never" | "read" | "session"; scope: "active" | "any"; signIn: "renewed" | "unheld" | "own" };

/** What a command gets that declares nothing, and a name nobody registered. */
export const restricted: Policy = ${JSON.stringify(RESTRICTED).replace(/"(\w+)":/g, " $1: ").replace(/,/g, ",").replace("}", " }")};

/** Every command of the registry with what it declares. */
export const commandPolicies = {
${commands.map(entry).join("")}} as const satisfies Record<string, Partial<Policy>>;

export type CommandName = keyof typeof commandPolicies;
`;
}

function commandTypes(commands: CommandContract[], failure: string) {
  const [failureAlias] = failure.split(".");
  const files = new Set([...commands.flatMap(({ used }) => [...used.files]), failureAlias.replace("_", "/")]);
  const line = ({ name, text, optional }: CommandContract["parameters"][number]) => `${name}${optional ? "?" : ""}: ${text}`;
  const args = ({ parameters }: CommandContract) => !parameters.length ? "undefined" : `{ ${parameters.map(line).join("; ").replace(/\n\s*/g, " ")} }`;
  return `${HEADER}${commands.some(({ used }) => used.channel) ? "import type { Channel } from \"@tauri-apps/api/core\";\n" : ""}${
    imports(files, commands.some(({ used }) => used.int64), "./types/", "../../utils/int64.ts")}
/** What the page sends with each command and what it gets back. A 64-bit integer is decimal text. */
export type CommandContracts = {
${commands.map((command) => `  ${command.name}: { args: ${args(command)}; result: ${command.result.replace(/\n\s*/g, " ")} };\n`).join("")}};

/** The JSON in the text of an error, when it has one. */
export type CommandFailure = ${failure};
`;
}

/** What the Rust side still declares as free JSON. It is \`unknown\` in the contracts and has to be read by hand. */
function coverage(commands: CommandContract[]) {
  const names = (found: CommandContract[]) => found.map(({ name }) => `  "${name}",\n`).join("");
  return `${HEADER}import type { CommandName } from "./policies.ts";

/** Commands with a result, or a part of it, that Rust declares as free JSON. It is \`unknown\` in the contracts. */
export const untypedResults: readonly CommandName[] = [
${names(commands.filter(({ untypedResult }) => untypedResult))}];

/** The same for arguments. */
export const untypedArguments: readonly CommandName[] = [
${names(commands.filter(({ untypedArguments }) => untypedArguments))}];
`;
}

/** The files that are there but would not be written. */
export function leftover(files: Map<string, string>): string[] {
  if (!existsSync(OUTPUT)) return [];
  return readdirSync(OUTPUT, { recursive: true, encoding: "utf8" }).map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith(".ts") && !files.has(path));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--root");
  const { files, report } = generate(at > 0 ? resolve(process.argv[at + 1]) : defaultRoot());
  for (const path of leftover(files)) rmSync(join(OUTPUT, path));
  for (const [path, text] of files) {
    mkdirSync(dirname(join(OUTPUT, path)), { recursive: true });
    writeFileSync(join(OUTPUT, path), text);
  }
  console.log(`${files.size} files in ${relative(process.cwd(), OUTPUT)} for ${report.commands.length} commands`);
}
