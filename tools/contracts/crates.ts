import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { expand } from "./macros.ts";
import { readItems, type Attribute, type Import, type Item, type RustType } from "./rust.ts";

export type TypeItem = Extract<Item, { kind: "struct" | "enum" | "alias" }>;
type FunctionItem = Extract<Item, { kind: "function" }>;

export class Module {
  readonly crate: Crate;
  readonly path: string[];
  /** Relative to the Kompress checkout, for messages. */
  readonly file: string;
  readonly types = new Map<string, TypeItem>();
  readonly functions: FunctionItem[] = [];
  /** Types that write or read themselves by hand, with the traits they do it for. */
  readonly byHand = new Map<string, string[]>();
  readonly imports: Import[] = [];
  private readonly children = new Map<string, () => Module>();
  private readonly loaded = new Map<string, Module>();

  constructor(crate: Crate, path: string[], file: string, items: Item[], directory: string) {
    this.crate = crate;
    this.path = path;
    this.file = crate.name === "crate" ? relative(crate.desktop, file) : relative(crate.root, file);
    this.add(items, file, directory);
  }

  private add(items: Item[], file: string, directory: string) {
    for (const item of items) {
      if (item.kind === "struct" || item.kind === "enum" || item.kind === "alias") this.types.set(item.name, item);
      else if (item.kind === "function") this.functions.push(item);
      else if (item.kind === "call") this.add(expand(item.name, item.tokens, file), file, directory);
      else if (item.kind === "use") this.imports.push(...item.imports);
      else if (item.kind === "impl") this.byHand.set(item.target, [...this.byHand.get(item.target) ?? [], item.trait]);
      else if (item.kind === "include" && item.path.endsWith(".rs")) {
        const included = join(dirname(file), item.path);
        this.add(readItems(readFileSync(included, "utf8"), included), included, directory);
      } else if (item.kind === "module") {
        const { name, items: inline } = item;
        this.children.set(name, () => {
          const path = [...this.path, name];
          if (inline) return new Module(this.crate, path, file, inline, join(directory, name));
          const own = pathOf(item.attributes, dirname(file))
            ?? [join(directory, `${name}.rs`), join(directory, name, "mod.rs")].find(existsSync);
          if (!own) throw new Error(`${this.file}: the file of module ${name} is missing`);
          return new Module(this.crate, path, own, readItems(readFileSync(own, "utf8"), own), join(directory, name));
        });
      }
    }
  }

  child(name: string): Module | undefined {
    const known = this.loaded.get(name);
    if (known) return known;
    const module = this.children.get(name)?.();
    if (module) this.loaded.set(name, module);
    return module;
  }

  get name() { return [this.crate.name, ...this.path].join("::"); }

  parent(): Module {
    return this.path.slice(0, -1).reduce<Module>((module, name) => module.child(name)!, this.crate.module);
  }

  /** This module and every one in it. */
  *all(): Iterable<Module> {
    yield this;
    for (const name of this.children.keys()) yield* this.child(name)!.all();
  }
}

function pathOf(attributes: Attribute[], directory: string) {
  const path = attributes.find((attribute) => attribute.name === "path");
  return path && join(directory, JSON.parse(path.text.slice(1)) as string);
}

export class Crate {
  readonly name: string;
  readonly root: string;
  readonly desktop: string;
  readonly module: Module;

  constructor(name: string, root: string, desktop: string, library: string) {
    this.name = name;
    this.root = root;
    this.desktop = desktop;
    this.module = new Module(this, [], library, readItems(readFileSync(library, "utf8"), library), dirname(library));
  }
}

/** A type of ours, or the full name of one that no crate here declares. */
export type Resolved = { module: Module; item: TypeItem } | { outside: string };

export class Workspace {
  readonly desktop: Crate;
  private readonly crates = new Map<string, Crate | null>();
  private readonly root: string;
  private readonly directory: string;

  /** `directory` is the desktop, `root` the Kompress checkout with `common` and `kompress-app`. */
  constructor(directory: string, root: string) {
    this.directory = directory;
    this.root = root;
    this.desktop = new Crate("crate", root, directory, join(directory, "src-tauri/src/lib.rs"));
  }

  private crate(name: string): Crate | null {
    const known = this.crates.get(name);
    if (known !== undefined) return known;
    const library = join(this.root, name.replaceAll("_", "-"), "src/lib.rs");
    const crate = existsSync(library) ? new Crate(name, this.root, this.directory, library) : null;
    this.crates.set(name, crate);
    return crate;
  }

  /** The type a path means inside `module`. */
  resolve(module: Module, segments: string[]): Resolved {
    const found = this.find(module, segments, new Set());
    return found ?? { outside: segments.filter(Boolean).join("::") };
  }

  /** `globs` is off for the path of a `use …::*` itself, which would otherwise look for its own start in itself. */
  private find(module: Module, segments: string[], seen: Set<string>, globs = true): Resolved | null {
    const key = `${module.name}|${segments.join("::")}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const [first, ...rest] = segments;
    if (first === "") return this.fromCrate(rest, seen);
    if (first === "crate") return this.find(module.crate.module, rest, seen);
    if (first === "self") return this.find(module, rest, seen);
    if (first === "super") return this.find(module.parent(), rest, seen);
    if (!rest.length) {
      const item = module.types.get(first);
      if (item) return { module, item };
    } else {
      const child = module.child(first);
      if (child) return this.find(child, rest, seen) ?? { outside: segments.join("::") };
    }
    const named = module.imports.find((item) => item.name === first);
    if (named) {
      const target = [...named.path, ...rest];
      return this.find(module, target[0] === first && target.length === segments.length ? ["", ...target] : target, seen)
        ?? { outside: target.join("::") };
    }
    for (const item of globs ? module.imports : []) {
      if (item.name !== "*") continue;
      const found = this.find(module, [...item.path, ...segments], seen, false);
      if (found && "item" in found) return found;
    }
    return this.fromCrate(segments, seen);
  }

  private fromCrate([name, ...rest]: string[], seen: Set<string>): Resolved | null {
    if (!rest.length) return null;
    const crate = this.crate(name);
    return crate && this.find(crate.module, rest, seen);
  }
}

export function typeName(type: RustType): string {
  if (type.kind === "list") return `[${typeName(type.item)}]`;
  if (type.kind === "tuple") return `(${type.items.map(typeName).join(", ")})`;
  return type.segments.join("::") + (type.args.length ? `<${type.args.map(typeName).join(", ")}>` : "");
}
