import type { Field, RustType, Variant } from "./rust.ts";
import { typeName, type Module, type Resolved, type TypeItem, type Workspace } from "./crates.ts";
import { derives, fieldName, prostOf, serdeOf, variantName } from "./serde.ts";
import { BY_HAND, OUTSIDE, ROUNDED_NUMBERS, WITH } from "./outside.ts";

/** An argument is read by Rust and a result is written by it. serde treats them differently. */
type Direction = "in" | "out";
type Context = {
  direction: Direction;
  /** Inside `Wire`, where 64-bit integers are text. */
  exact: boolean;
  generics: Map<string, string>;
  /** Where the type stands, for messages. */
  site: string;
  /** The type of ours around it, or the command itself. */
  owner: string;
  used: Uses;
};
/** What a text needs to be imported, and whether a value without a type crosses. */
type Uses = { files: Set<string>; int64: boolean; channel: boolean; untyped: boolean };
const uses = (): Uses => ({ files: new Set(), int64: false, channel: false, untyped: false });

type Declaration = { file: string; name: string; text: string; used: Uses };
/** Stands behind the name of a type that crosses with rounded numbers until all types are known. */
const ROUNDED = "~";
export type CommandContract = {
  name: string;
  source: string;
  parameters: { name: string; text: string; optional: boolean }[];
  result: string;
  used: Uses;
  untypedArguments: boolean;
  untypedResult: boolean;
};

const PLAIN_NUMBERS = new Set(["u8", "u16", "u32", "i8", "i16", "i32", "f32", "f64", "usize", "isize"]);
const WIDE_NUMBERS = new Set(["i64", "u64", "i128", "u128"]);
/** Given by Tauri, never sent by the page. */
const INJECTED = new Set(["tauri::State", "tauri::AppHandle", "tauri::WebviewWindow", "tauri::Window"]);

const pascal = (name: string) => name.split("_").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join("");
const camel = (name: string) => { const all = pascal(name); return all && all[0].toLowerCase() + all.slice(1); };
const key = (name: string) => /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
const union = (parts: string[]) => [...new Set(parts)].join(" | ");
const listOf = (text: string) => /[|&]/.test(text.replace(/[({<][^]*[)}>]/g, "")) ? `(${text})[]` : `${text}[]`;
const indent = (text: string) => text.replace(/\n/g, "\n  ");
const object = (fields: string[]) => fields.length ? `{\n  ${fields.map(indent).join("\n  ")}\n}` : "Record<string, never>";

export class Contracts {
  readonly commands = new Map<string, CommandContract>();
  /** The types and commands with a 64-bit integer that crosses as a JavaScript number. */
  readonly rounded = new Set<string>();
  private readonly declarations = new Map<string, Declaration>();
  private readonly differing = new Map<string, boolean>();
  private readonly holdingWide = new Map<string, boolean>();
  private readonly workspace: Workspace;
  private readonly allowed: Record<string, string>;

  /** `allowed` names who may send 64-bit integers as numbers, and why. */
  constructor(workspace: Workspace, allowed = ROUNDED_NUMBERS) {
    this.workspace = workspace;
    this.allowed = allowed;
  }

  /** Reads the function of a command. `name` is the one the registry declares for it. */
  add(name: string, path: string[]) {
    const module = path.slice(0, -1).reduce<Module | undefined>((module, segment) => module?.child(segment), this.workspace.desktop.module);
    const command = module?.functions.find((item) => item.name === path.at(-1));
    if (!module || !command) throw new Error(`${path.join("::")} is registered but not found`);
    const attribute = command.attributes.find((item) => item.name === "tauri::command");
    if (!attribute) throw new Error(`${path.join("::")} is registered but is no command`);
    const renamed = /rename="(\w+)"/.exec(attribute.text)?.[1];
    if ((renamed ?? command.name) !== name) throw new Error(`${path.join("::")} is called ${renamed ?? command.name}, the registry says ${name}`);
    const snake = attribute.text.includes("rename_all=\"snake_case\"");
    const site = `${name} (${module.file}:${command.line})`;
    const args = uses();
    const result = uses();
    const context = (direction: Direction, used: Uses): Context => ({ direction, exact: false, generics: new Map(), site, owner: name, used });
    const contract: CommandContract = {
      name,
      source: module.file,
      parameters: command.parameters.filter(({ type }) => !this.injected(type, module)).map(({ name, type }) => ({
        name: snake ? name : camel(name),
        text: this.text(type, module, context("in", args)),
        optional: this.isOption(type, module),
      })),
      result: this.text(this.success(command.result, module), module, context("out", result)),
      used: { files: new Set([...args.files, ...result.files]), int64: args.int64 || result.int64, channel: args.channel || result.channel, untyped: false },
      untypedArguments: args.untyped,
      untypedResult: result.untyped,
    };
    this.commands.set(name, contract);
  }

  /** What every command answers when it fails, as JSON in the text of its error. */
  fail(path: string[]): string {
    const used = uses();
    const type: RustType = { kind: "path", segments: ["crate", ...path], args: [] };
    return this.text(type, this.workspace.desktop.module, { direction: "out", exact: false, generics: new Map(), site: path.join("::"), owner: path.join("::"), used });
  }

  /** The declarations by file, each file with what it imports. */
  files(): Map<string, { declarations: Declaration[]; used: Uses }> {
    this.nameRounded();
    const files = new Map<string, { declarations: Declaration[]; used: Uses }>();
    for (const declaration of [...this.declarations.values()].sort((a, b) => a.name < b.name ? -1 : 1)) {
      const file = files.get(declaration.file) ?? { declarations: [], used: uses() };
      const taken = file.declarations.find((other) => other.name === declaration.name);
      if (taken) throw new Error(`${declaration.file}: two types are called ${declaration.name}`);
      file.declarations.push(declaration);
      for (const used of declaration.used.files) if (used !== declaration.file) file.used.files.add(used);
      file.used.int64 ||= declaration.used.int64;
      files.set(declaration.file, file);
    }
    return new Map([...files].sort(([a], [b]) => a < b ? -1 : 1));
  }

  /** A type that crosses in both ways needs two names. Otherwise its own is enough. */
  private nameRounded() {
    const names = new Set([...this.declarations.values()].map(({ file, name }) => `${alias(file)}.${name}`));
    const renamed = (text: string) => text.replace(/([\w]+\.\w+)~/g, (_, name: string) => name + (names.has(name) ? "Rounded" : ""));
    for (const command of this.commands.values()) {
      command.result = renamed(command.result);
      for (const parameter of command.parameters) parameter.text = renamed(parameter.text);
    }
    for (const declaration of this.declarations.values()) {
      const own = `${alias(declaration.file)}.`;
      declaration.text = renamed(declaration.text).replaceAll(new RegExp(`\\b${own.replace(".", "\\.")}`, "g"), "");
      declaration.name = renamed(own + declaration.name).slice(own.length);
    }
  }

  private success(result: RustType | null, module: Module): RustType {
    if (!result) return { kind: "tuple", items: [] };
    if (result.kind !== "path" || result.segments.at(-1) !== "Result") return result;
    const [value, error] = result.args;
    if (typeName(error) !== "String") throw new Error(`${module.file}: a command fails with ${typeName(error)}, the page expects text`);
    return value;
  }

  private outside(type: RustType, module: Module): string | null {
    if (type.kind !== "path") return null;
    const found = this.workspace.resolve(module, type.segments);
    return "outside" in found ? found.outside : null;
  }

  private injected(type: RustType, module: Module) {
    return INJECTED.has(this.outside(type, module) ?? "");
  }

  private isOption(type: RustType, module: Module) {
    return /(^|::)Option$/.test(this.outside(type, module) ?? "");
  }

  text(type: RustType, module: Module, context: Context): string {
    if (type.kind === "tuple") return type.items.length ? `[${type.items.map((item) => this.text(item, module, context)).join(", ")}]` : "null";
    if (type.kind === "list") return listOf(this.text(type.item, module, context));
    const generic = type.segments.length === 1 && context.generics.get(type.segments[0]);
    if (generic) return generic;
    const found = this.workspace.resolve(module, type.segments);
    return "outside" in found ? this.outsideText(found.outside, type, module, context) : this.ownText(found, type, module, context);
  }

  private outsideText(name: string, type: Extract<RustType, { kind: "path" }>, module: Module, context: Context): string {
    const inner = (index = 0) => this.text(type.args[index], module, context);
    const last = name.split("::").at(-1)!;
    if (PLAIN_NUMBERS.has(name)) return "number";
    if (WIDE_NUMBERS.has(name)) {
      if (!context.exact) {
        if (!this.allowed[context.owner]) throw new Error(`${context.site}: ${context.owner} sends ${name} as a JavaScript number. Use Wire, or say in outside.ts why it stays small.`);
        this.rounded.add(context.owner);
        return "number";
      }
      context.used.int64 = true;
      return "Int64";
    }
    if (name === "contract::Int64") { context.used.int64 = true; return "Int64"; }
    if (["String", "str", "char"].includes(last)) return "string";
    if (name === "bool") return "boolean";
    if (last === "Option") { const text = inner(); return text === "unknown" ? text : `${text} | null`; }
    if (["Vec", "HashSet", "BTreeSet", "VecDeque"].includes(last)) return listOf(inner());
    if (["Box", "Arc", "Rc", "Cow"].includes(last)) return inner(type.args.length - 1);
    if (["HashMap", "BTreeMap"].includes(last)) return `Record<string, ${inner(1)}>`;
    if (name === "serde_json::Value") { context.used.untyped = true; return "unknown"; }
    if (name === "serde_json::Map") { context.used.untyped = true; return "Record<string, unknown>"; }
    if (name === "tauri::ipc::Response") return "ArrayBuffer";
    if (name === "tauri::ipc::Channel") {
      // The page listens to it, so its messages go the other way.
      context.used.channel = true;
      return `Channel<${this.text(type.args[0], module, { ...context, direction: "out" })}>`;
    }
    const known = OUTSIDE[name];
    if (known) return known;
    throw new Error(`${context.site}: nobody says how ${name} crosses, see outside.ts`);
  }

  private ownText(found: Extract<Resolved, { item: TypeItem }>, type: Extract<RustType, { kind: "path" }>, module: Module, context: Context): string {
    const { item } = found;
    const full = `${found.module.name}::${item.name}`;
    if (full === "crate::wire::Wire") return this.text(type.args[0], module, { ...context, exact: true });
    if (full === "crate::wire::Number") return this.enumeration(type.args[0], module, context);
    if (BY_HAND[full]) return BY_HAND[full];
    const generics = new Map(item.generics.map((name, i) => [name, this.text(type.args[i], module, context)]));
    if (item.kind === "alias") return this.text(item.type, found.module, { ...context, generics });
    const trait = context.direction === "in" ? "Deserialize" : "Serialize";
    if (found.module.byHand.get(item.name)?.includes(trait)) throw new Error(`${context.site}: ${full} writes its own ${trait}, see outside.ts`);
    if (!derives(item.attributes, trait)) throw new Error(`${context.site}: ${full} has no ${trait}`);
    // The few generic types are written out where they are used.
    if (item.generics.length) return this.body(found, { ...context, generics, owner: full });
    const transparent = item.kind === "struct" && item.tuple?.length === 1;
    if (transparent) return this.body(found, context);
    const declaration = this.declaration(found, context);
    context.used.files.add(declaration.file);
    context.used.untyped ||= declaration.used.untyped;
    return `${alias(declaration.file)}.${declaration.name}`;
  }

  private declaration(found: Extract<Resolved, { item: TypeItem }>, context: Context): Declaration {
    const { file, prefix } = place(found.module);
    const input = context.direction === "in" && this.differs(found);
    const rounded = !context.exact && this.holdsWide(found);
    // A message keeps an enum as its number. Where serde writes the enum itself it is a word.
    const word = found.item.kind === "enum" && derives(found.item.attributes, "Enumeration") ? "Name" : "";
    const name = prefix + found.item.name + word + (input ? "Input" : "") + (rounded ? ROUNDED : "");
    const id = `${file}|${name}`;
    const known = this.declarations.get(id);
    if (known) return known;
    const used = uses();
    const declaration: Declaration = { file, name, text: "", used };
    this.declarations.set(id, declaration);
    declaration.text = this.body(found, { ...context, generics: new Map(), owner: `${found.module.name}::${found.item.name}`, used });
    return declaration;
  }

  private body(found: Extract<Resolved, { item: TypeItem }>, context: Context): string {
    const { module, item } = found;
    if (item.kind === "alias") throw new Error(`${item.name} is an alias`);
    const serde = serdeOf(item.attributes);
    const from = context.direction === "in" ? serde.try_from ?? serde.from : serde.into;
    if (typeof from === "string") return this.text({ kind: "path", segments: from.split("::"), args: [] }, module, context);
    if (item.kind === "struct") {
      if (item.tuple) {
        const parts = item.tuple.map((field) => this.fieldText(field, module, context));
        return parts.length === 1 ? parts[0] : `[${parts.join(", ")}]`;
      }
      return item.fields ? this.struct(item.fields, serde.rename_all, !!serde.default, module, context) : "null";
    }
    const variants = item.variants.filter((variant) => !serdeOf(variant.attributes).skip);
    const { tag, content } = serde;
    return union(variants.map((variant) => this.variant(variant, { tag, content, rename: serde.rename_all, fields: serde.rename_all_fields, untagged: !!serde.untagged }, module, context)));
  }

  private variant(variant: Variant, rule: { tag?: string | true; content?: string | true; rename?: string | true; fields?: string | true; untagged: boolean },
    module: Module, context: Context): string {
    const own = serdeOf(variant.attributes);
    const name = JSON.stringify(variantName(variant, rule.rename));
    const payload = variant.fields ? this.struct(variant.fields, own.rename_all ?? rule.fields, !!own.default, module, context)
      : !variant.tuple ? null
      : variant.tuple.length === 1 ? this.fieldText(variant.tuple[0], module, context)
      : `[${variant.tuple.map((field) => this.fieldText(field, module, context)).join(", ")}]`;
    if (rule.untagged || own.untagged) return payload ?? "null";
    if (typeof rule.tag !== "string") return payload === null ? name : `{ ${key(JSON.parse(name) as string)}: ${payload} }`;
    if (typeof rule.content === "string") return `{ ${key(rule.tag)}: ${name}${payload === null ? "" : `; ${key(rule.content)}: ${payload}`} }`;
    if (payload === null || payload === "Record<string, never>") return `{ ${key(rule.tag)}: ${name} }`;
    return variant.fields ? payload.replace("{\n", `{\n  ${key(rule.tag)}: ${name};\n`) : `{ ${key(rule.tag)}: ${name} } & ${payload}`;
  }

  private struct(fields: Field[], rename: string | true | undefined, defaults: boolean, module: Module, context: Context): string {
    const own: string[] = [];
    const flat: string[] = [];
    for (const field of fields) {
      const serde = serdeOf(field.attributes);
      if (serde.skip || serde[context.direction === "in" ? "skip_deserializing" : "skip_serializing"]) continue;
      const text = this.fieldText(field, module, context);
      if (serde.flatten) { flat.push(text); continue; }
      const optional = context.direction === "in" ? defaults || !!serde.default || this.isOption(field.type, module) : !!serde.skip_serializing_if;
      own.push(`${key(fieldName(field, rename))}${optional ? "?" : ""}: ${text};`);
    }
    return [...own.length || !flat.length ? [object(own)] : [], ...flat].join(" & ");
  }

  private fieldText(field: Field, module: Module, context: Context): string {
    const serde = serdeOf(field.attributes);
    const by = serde.with ?? serde[context.direction === "in" ? "deserialize_with" : "serialize_with"];
    if (typeof by === "string") {
      const known = WITH[by];
      if (!known) throw new Error(`${context.site}: nobody says how ${by} writes ${field.name}, see outside.ts`);
      if (known.includes("Int64")) context.used.int64 = true;
      return known;
    }
    // A message keeps an enum as its number.
    const enumeration = prostOf(field.attributes, "enumeration");
    if (enumeration === undefined) return this.text(field.type, module, context);
    const text = this.enumeration({ kind: "path", segments: enumeration.split("::"), args: [] }, module, context);
    const shape = this.text(field.type, module, { ...context, used: uses() });
    return shape.replace("number", text);
  }

  /** The numbers of an enum of a message. */
  private enumeration(type: RustType, module: Module, context: Context): string {
    const found = type.kind === "path" && this.workspace.resolve(module, type.segments);
    if (!found || !("item" in found) || found.item.kind !== "enum") throw new Error(`${context.site}: the enum ${typeName(type)} is not found`);
    const numbers = this.numbers(found.module, found.item);
    context.used.files.add(numbers.file);
    return `${alias(numbers.file)}.${numbers.name}`;
  }

  private numbers(module: Module, item: Extract<TypeItem, { kind: "enum" }>): Declaration {
    const { file, prefix } = place(module);
    const name = prefix + item.name;
    const id = `${file}|${name}`;
    const known = this.declarations.get(id);
    if (known) return known;
    const values = item.variants.map((variant) => `${variant.name}: ${variant.value}`);
    const declaration: Declaration = { file, name, text: `numbers:{ ${values.join(", ")} }`, used: uses() };
    this.declarations.set(id, declaration);
    return declaration;
  }

  /** Whether a 64-bit integer is anywhere in the type. */
  private holdsWide(found: Extract<Resolved, { item: TypeItem }>): boolean {
    const id = `${found.module.name}::${found.item.name}`;
    const known = this.holdingWide.get(id);
    if (known !== undefined) return known;
    this.holdingWide.set(id, false);
    const { item, module } = found;
    const fields = item.kind === "alias" ? [item.type] : (item.kind === "struct" ? item.fields ?? item.tuple ?? []
      : item.variants.flatMap((variant) => variant.fields ?? variant.tuple ?? [])).filter((field) => {
      const serde = serdeOf(field.attributes);
      return !serde.skip && !serde.with && !serde.serialize_with && !serde.deserialize_with;
    }).map((field) => field.type);
    const result = fields.some((type) => this.typeHoldsWide(type, module));
    this.holdingWide.set(id, result);
    return result;
  }

  private typeHoldsWide(type: RustType, module: Module): boolean {
    if (type.kind === "list") return this.typeHoldsWide(type.item, module);
    if (type.kind === "tuple") return type.items.some((item) => this.typeHoldsWide(item, module));
    const found = this.workspace.resolve(module, type.segments);
    return ("item" in found ? this.holdsWide(found) : WIDE_NUMBERS.has(found.outside)) || type.args.some((item) => this.typeHoldsWide(item, module));
  }

  /** Whether Rust reads more than it writes: fields that may be left out. */
  private differs(found: Extract<Resolved, { item: TypeItem }>): boolean {
    const id = `${found.module.name}::${found.item.name}`;
    const known = this.differing.get(id);
    if (known !== undefined) return known;
    this.differing.set(id, false);
    const { item, module } = found;
    const serde = item.kind === "alias" ? {} : serdeOf(item.attributes);
    const fields = item.kind === "alias" ? [{ name: "", type: item.type, attributes: [] }]
      : item.kind === "struct" ? item.fields ?? item.tuple ?? [] : item.variants.flatMap((variant) => variant.fields ?? variant.tuple ?? []);
    const named = item.kind === "struct" ? !!item.fields : item.kind === "enum" && item.variants.some((variant) => variant.fields);
    const result = named && !!serde.default || fields.some((field) => {
      const own = serdeOf(field.attributes);
      if (own.skip) return false;
      if (own.default || own.skip_serializing_if || own.skip_serializing || own.skip_deserializing) return true;
      return named && this.isOption(field.type, module) || this.typeDiffers(field.type, module);
    });
    this.differing.set(id, result);
    return result;
  }

  private typeDiffers(type: RustType, module: Module): boolean {
    if (type.kind === "list") return this.typeDiffers(type.item, module);
    if (type.kind === "tuple") return type.items.some((item) => this.typeDiffers(item, module));
    const found = this.workspace.resolve(module, type.segments);
    return "item" in found && this.differs(found) || type.args.some((item) => this.typeDiffers(item, module));
  }
}

/** The file a type is declared in, and the prefix that keeps types of inner modules apart. */
function place(module: Module): { file: string; prefix: string } {
  const [group, path] = module.crate.name === "crate" ? ["desktop", module.path[0] === "commands" ? module.path.slice(1) : module.path]
    : module.crate.name === "common" && module.path[0] === "proto" ? ["proto", module.path.slice(2)]
    : [module.crate.name, module.path];
  if (group !== "proto") return { file: `${group}/${path.join("_") || "root"}`, prefix: "" };
  return { file: `${group}/${path[0]}`, prefix: path.slice(1).map(pascal).join("") };
}

export const alias = (file: string) => file.replace("/", "_");
