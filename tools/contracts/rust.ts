/** Reads the items of a Rust file that the contracts need. It knows no more of the language than they do. */

export type Token = { kind: "ident" | "text" | "number" | "life" | "punct"; value: string; line: number };

/** `segments` are the names of a path. Only its last segment can have arguments here. */
export type RustType =
  | { kind: "path"; segments: string[]; args: RustType[] }
  | { kind: "tuple"; items: RustType[] }
  | { kind: "list"; item: RustType };

/** One `#[name(...)]`. `text` holds its tokens without spaces, `tokens` the ones in the brackets. */
export type Attribute = { name: string; text: string; tokens: Token[] };
export type Field = { name: string; type: RustType; attributes: Attribute[] };
export type Variant = { name: string; attributes: Attribute[]; fields: Field[] | null; tuple: Field[] | null; value: number | null };
export type Parameter = { name: string; type: RustType };
export type Item =
  | { kind: "struct"; name: string; attributes: Attribute[]; generics: string[]; fields: Field[] | null; tuple: Field[] | null; line: number }
  | { kind: "enum"; name: string; attributes: Attribute[]; generics: string[]; variants: Variant[]; line: number }
  | { kind: "alias"; name: string; generics: string[]; type: RustType }
  | { kind: "function"; name: string; attributes: Attribute[]; parameters: Parameter[]; result: RustType | null; line: number }
  | { kind: "module"; name: string; attributes: Attribute[]; items: Item[] | null }
  | { kind: "use"; imports: Import[] }
  | { kind: "include"; path: string }
  | { kind: "call"; name: string; tokens: Token[] }
  /** `impl Trait for Type`, to notice a type that writes or reads itself by hand. */
  | { kind: "impl"; trait: string; target: string };
/** `name` is how the file calls it, or `*` for everything in `path`. */
export type Import = { path: string[]; name: string };

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let i = 0;
  const fail = (message: string): never => { throw new Error(`line ${line}: ${message}`); };
  const push = (kind: Token["kind"], value: string) => {
    tokens.push({ kind, value, line });
    for (const char of value) if (char === "\n") line += 1;
  };
  while (i < source.length) {
    const char = source[i];
    const rest = source.slice(i, i + 2);
    if (char === "\n") { line += 1; i += 1; continue; }
    if (/\s/.test(char)) { i += 1; continue; }
    if (rest === "//") { while (i < source.length && source[i] !== "\n") i += 1; continue; }
    if (rest === "/*") {
      let depth = 0;
      do {
        const pair = source.slice(i, i + 2);
        if (pair === "/*") { depth += 1; i += 2; } else if (pair === "*/") { depth -= 1; i += 2; } else {
          if (source[i] === "\n") line += 1;
          i += 1;
        }
      } while (depth > 0 && i < source.length);
      continue;
    }
    const raw = /^(?:b|c)?r(#*)"/.exec(source.slice(i, i + 12));
    if (raw) {
      const end = source.indexOf(`"${raw[1]}`, i + raw[0].length);
      if (end < 0) fail("a raw string has no end");
      push("text", source.slice(i + raw[0].length, end));
      i = end + 1 + raw[1].length;
      continue;
    }
    if (char === "\"" || rest === "b\"" || rest === "c\"") {
      let end = i + (char === "\"" ? 1 : 2);
      const start = end;
      while (source[end] !== "\"") {
        if (end >= source.length) fail("a string has no end");
        end += source[end] === "\\" ? 2 : 1;
      }
      push("text", source.slice(start, end));
      i = end + 1;
      continue;
    }
    if (char === "'" || rest === "b'") {
      const at = char === "'" ? i + 1 : i + 2;
      const literal = /^(?:\\(?:u\{[^}]*\}|x..|.)|[^\\'])'/su.exec(source.slice(at, at + 16));
      if (literal) { push("text", literal[0].slice(0, -1)); i = at + literal[0].length; continue; }
      const life = /^\w+/.exec(source.slice(at));
      if (!life) fail("a quote stands alone");
      push("life", life![0]);
      i = at + life![0].length;
      continue;
    }
    const word = /^(?:r#)?[\p{L}_][\p{L}\p{N}_]*/u.exec(source.slice(i, i + 200));
    if (word) { push("ident", word[0].replace(/^r#/, "")); i += word[0].length; continue; }
    const number = /^\d[\w]*(?:\.\d[\w]*)?/.exec(source.slice(i, i + 80));
    if (number) { push("number", number[0]); i += number[0].length; continue; }
    if (["::", "->", "=>"].includes(rest)) { push("punct", rest); i += 2; continue; }
    push("punct", char);
    i += 1;
  }
  return tokens;
}

const CLOSING: Record<string, string> = { "(": ")", "[": "]", "{": "}" };

export class Reader {
  readonly tokens: Token[];
  private readonly file: string;
  at = 0;

  constructor(tokens: Token[], file: string) {
    this.tokens = tokens;
    this.file = file;
  }

  get done() { return this.at >= this.tokens.length; }
  peek(offset = 0) { return this.tokens[this.at + offset]?.value; }
  is(value: string, offset = 0) {
    const token = this.tokens[this.at + offset];
    return !!token && token.kind !== "text" && token.value === value;
  }
  fail(message: string): never {
    throw new Error(`${this.file}:${this.tokens[Math.min(this.at, this.tokens.length - 1)]?.line ?? 0}: ${message}`);
  }
  take(value?: string): string {
    const token = this.tokens[this.at];
    if (!token || value !== undefined && !this.is(value)) this.fail(`expected ${value ?? "more"}, found ${token?.value ?? "the end"}`);
    this.at += 1;
    return token.value;
  }
  skip(value: string) {
    if (!this.is(value)) return false;
    this.at += 1;
    return true;
  }
  ident() {
    if (this.tokens[this.at]?.kind !== "ident") this.fail(`expected a name, found ${this.peek()}`);
    return this.take();
  }
  /** The tokens inside the brackets that open here. Goes on behind them. */
  group(): Reader {
    const open = this.take();
    const stack = [CLOSING[open] ?? this.fail(`${open} opens nothing`)];
    const start = this.at;
    while (stack.length) {
      const token = this.tokens[this.at] ?? this.fail(`${open} is never closed`);
      if (token.kind === "punct") {
        if (CLOSING[token.value]) stack.push(CLOSING[token.value]);
        else if (token.value === stack.at(-1)) stack.pop();
        else if (Object.values(CLOSING).includes(token.value)) this.fail(`${token.value} closes nothing`);
      }
      this.at += 1;
    }
    return new Reader(this.tokens.slice(start, this.at - 1), this.file);
  }
  /** Goes behind the next `;`, or behind the block that comes before it. */
  skipItem() {
    while (!this.done) {
      if (this.is(";")) { this.at += 1; return; }
      if (this.is("{")) { this.group(); return; }
      if (this.is("(") || this.is("[")) this.group();
      else this.at += 1;
    }
  }
  attributes(): Attribute[] {
    const found: Attribute[] = [];
    while (this.is("#")) {
      const inner = this.is("!", 1);
      this.at += inner ? 2 : 1;
      const body = this.group();
      if (inner) continue;
      let name = body.take();
      while (body.skip("::")) name += `::${body.take()}`;
      found.push({ name, text: body.tokens.slice(body.at).map((token) => token.kind === "text" ? JSON.stringify(token.value) : token.value).join(""),
        tokens: body.is("(") ? body.group().tokens : body.tokens.slice(body.at) });
    }
    return found;
  }
  visibility() {
    if (this.skip("pub") && this.is("(")) this.group();
  }
  generics(): string[] {
    const names: string[] = [];
    if (!this.is("<")) return names;
    let depth = 0;
    let expected = true;
    do {
      if (this.is("<")) depth += 1;
      else if (this.is(">")) depth -= 1;
      else if (depth === 1 && this.is(",")) expected = true;
      else if (depth === 1 && expected && this.tokens[this.at].kind !== "life") { names.push(this.peek()!); expected = false; }
      else expected = false;
      this.at += 1;
    } while (depth > 0);
    return names;
  }
  type(): RustType {
    while (this.skip("&") || this.skip("mut") || this.skip("dyn")) if (this.tokens[this.at]?.kind === "life") this.at += 1;
    if (this.is("(")) {
      const body = this.group();
      const items: RustType[] = [];
      while (!body.done) { items.push(body.type()); body.skip(","); }
      return { kind: "tuple", items };
    }
    if (this.is("[")) return { kind: "list", item: this.group().type() };
    const segments: string[] = [];
    if (this.skip("::")) segments.push("");
    let args: RustType[] = [];
    do {
      segments.push(this.ident());
      if (!this.is("<")) continue;
      this.at += 1;
      args = [];
      while (!this.skip(">")) {
        if (this.tokens[this.at].kind === "life") this.at += 1;
        // `Output = T` names a part of a trait. No contract has one.
        else if (this.is("=", 1)) { this.at += 2; this.type(); }
        else args.push(this.type());
        this.skip(",");
      }
      // `Fn(A) -> B`, likewise only in types that never cross.
    } while (this.skip("::"));
    if (this.is("(")) { this.group(); if (this.skip("->")) this.type(); }
    while (this.skip("+")) { if (this.tokens[this.at].kind === "life") this.at += 1; else this.type(); }
    return { kind: "path", segments, args };
  }
  fields(): Field[] {
    const fields: Field[] = [];
    while (!this.done) {
      const attributes = this.attributes();
      this.visibility();
      const name = this.ident();
      this.take(":");
      fields.push({ name, type: this.type(), attributes });
      if (!this.done) this.take(",");
    }
    return fields;
  }
  tuple(): Field[] {
    const fields: Field[] = [];
    while (!this.done) {
      const attributes = this.attributes();
      this.visibility();
      fields.push({ name: String(fields.length), type: this.type(), attributes });
      if (!this.done) this.take(",");
    }
    return fields;
  }
}

function imports(reader: Reader, prefix: string[]): Import[] {
  if (reader.is("{")) {
    const body = reader.group();
    const found: Import[] = [];
    while (!body.done) { found.push(...imports(body, prefix)); body.skip(","); }
    return found;
  }
  if (reader.skip("*")) return [{ path: prefix, name: "*" }];
  const segment = reader.ident();
  if (reader.skip("::")) return imports(reader, [...prefix, segment]);
  const path = segment === "self" && prefix.length ? prefix : [...prefix, segment];
  return [{ path, name: reader.skip("as") ? reader.take() : path.at(-1)! }];
}

export function readItems(source: string, file: string): Item[] {
  return items(new Reader(tokenize(source), file));
}

function items(reader: Reader): Item[] {
  const found: Item[] = [];
  while (!reader.done) {
    const attributes = reader.attributes();
    if (reader.done) break;
    const line = reader.tokens[reader.at].line;
    reader.visibility();
    if (attributes.some((attribute) => attribute.name === "cfg" && attribute.text === "(test)" || attribute.name === "test")) { reader.skipItem(); continue; }
    while (["async", "unsafe", "default", "extern"].some((word) => reader.is(word)) || reader.is("const") && ["fn", "async", "unsafe"].includes(reader.peek(1) ?? "")) {
      reader.at += 1;
      if (reader.tokens[reader.at]?.kind === "text") reader.at += 1;
    }
    if (reader.skip("use")) {
      reader.skip("::");
      found.push({ kind: "use", imports: imports(reader, []) });
      reader.take(";");
    } else if (reader.skip("mod")) {
      const name = reader.ident();
      found.push({ kind: "module", name, attributes, items: reader.skip(";") ? null : items(reader.group()) });
    } else if (reader.skip("struct")) {
      const name = reader.ident();
      const generics = reader.generics();
      let fields: Field[] | null = null;
      let tuple: Field[] | null = null;
      if (reader.is("{")) fields = reader.group().fields();
      else if (reader.is("(")) { tuple = reader.group().tuple(); reader.skipItem(); }
      else reader.skipItem();
      found.push({ kind: "struct", name, attributes, generics, fields, tuple, line });
    } else if (reader.skip("enum")) {
      const name = reader.ident();
      const generics = reader.generics();
      const body = reader.group();
      const variants: Variant[] = [];
      while (!body.done) {
        const own = body.attributes();
        const variant: Variant = { name: body.ident(), attributes: own, fields: null, tuple: null, value: null };
        if (body.is("{")) variant.fields = body.group().fields();
        else if (body.is("(")) variant.tuple = body.group().tuple();
        if (body.skip("=")) {
          const sign = body.skip("-") ? -1 : 1;
          variant.value = sign * Number(body.take().replace(/_/g, ""));
        }
        variants.push(variant);
        if (!body.done) body.take(",");
      }
      found.push({ kind: "enum", name, attributes, generics, variants, line });
    } else if (reader.skip("type")) {
      const name = reader.ident();
      const generics = reader.generics();
      reader.take("=");
      found.push({ kind: "alias", name, generics, type: reader.type() });
      reader.take(";");
    } else if (reader.skip("fn")) {
      const name = reader.ident();
      reader.generics();
      const body = reader.group();
      const command = attributes.some((attribute) => attribute.name === "tauri::command");
      const parameters: Parameter[] = [];
      let result: RustType | null = null;
      // Only commands are read. Other functions may use types this reader does not know.
      if (command) {
        while (!body.done) {
          body.attributes();
          body.skip("mut");
          const parameter = body.ident();
          body.take(":");
          parameters.push({ name: parameter, type: body.type() });
          if (!body.done) body.take(",");
        }
        if (reader.skip("->")) result = reader.type();
      }
      reader.skipItem();
      found.push({ kind: "function", name, attributes, parameters, result, line });
    } else if (reader.skip("impl")) {
      reader.generics();
      let trait = "";
      let target = "";
      let last = "";
      while (!reader.done && !reader.is("{") && !reader.is("where")) {
        if (reader.skip("for")) { trait = last; last = ""; continue; }
        if (reader.is("<")) { reader.generics(); continue; }
        if (reader.is("(") || reader.is("[")) { reader.group(); continue; }
        if (reader.tokens[reader.at].kind === "ident") last = reader.peek()!;
        reader.at += 1;
      }
      target = last;
      reader.skipItem();
      if (trait) found.push({ kind: "impl", trait, target });
    } else if (reader.tokens[reader.at].kind === "ident" && reader.is("!", 1)) {
      const name = reader.take();
      reader.at += 1;
      if (name === "macro_rules") reader.at += 1;
      const body = reader.group();
      reader.skip(";");
      if (name === "include") found.push({ kind: "include", path: body.take() });
      else if (name !== "macro_rules") found.push({ kind: "call", name, tokens: body.tokens });
    } else {
      // Constants, statics, traits and whatever else carries no contract.
      reader.at += 1;
      reader.skipItem();
    }
  }
  return found;
}
