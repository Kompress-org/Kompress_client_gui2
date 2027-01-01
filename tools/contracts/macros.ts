import { Reader, type Item, type RustType, type Token, type Variant } from "./rust.ts";

const path = (...segments: string[]): RustType => ({ kind: "path", segments, args: [] });
const attribute = (name: string, tokens: Token[]) => ({ name, text: tokens.map(({ kind, value }) => kind === "text" ? JSON.stringify(value) : value).join(""), tokens });
const token = (kind: Token["kind"], value: string): Token => ({ kind, value, line: 0 });
const result = (type: RustType): RustType => ({ kind: "path", segments: ["Result"], args: [type, path("String")] });

/**
 * The items behind the few macros of ours that declare types or commands. They are written down
 * here because reading Rust macros in general would take a compiler. Another macro has to be added,
 * the generator misses what it declares and says so.
 */
export function expand(name: string, tokens: Token[], file: string): Item[] {
  const reader = new Reader(tokens, file);
  const command = (name: string, payload: RustType, answer: RustType): Item => ({
    kind: "function", name, line: tokens[0].line, attributes: [attribute("tauri::command", [])],
    parameters: [{ name: "payload", type: payload }], result: result(answer),
  });
  switch (name) {
    // ui-guide: an enum with the text of each variant.
    case "vocabulary": {
      const name = reader.ident();
      const body = reader.group();
      const variants: Variant[] = [];
      while (!body.done) {
        const variant = body.ident();
        body.take("=>");
        const rename = attribute("serde", [token("ident", "rename"), token("punct", "="), token("text", body.take())]);
        variants.push({ name: variant, attributes: [rename], fields: null, tuple: null, value: null });
        body.skip(",");
      }
      const derive = attribute("derive", [token("ident", "Serialize"), token("punct", ","), token("ident", "Deserialize")]);
      return [{ kind: "enum", name, attributes: [derive], generics: [], variants, line: tokens[0].line }];
    }
    // common::domain: an identity or a counter. 64-bit ones cross as decimal text.
    case "positive": {
      reader.attributes();
      const name = reader.ident();
      const integer = reader.group().type();
      const wide = integer.kind === "path" && integer.segments[0] === "i64";
      return [{ kind: "alias", name, generics: [], type: wide ? path("contract", "Int64") : integer }];
    }
    case "token": {
      reader.attributes();
      return [{ kind: "alias", name: reader.ident(), generics: [], type: path("String") }];
    }
    // src-tauri, connect_tables.rs: `Client { command: method(Request) -> Response; }`
    case "commands": {
      const commands: Item[] = [];
      while (!reader.done) {
        reader.ident();
        const body = reader.group();
        while (!body.done) {
          const name = body.ident();
          body.take(":");
          body.ident();
          const request = body.group().ident();
          body.take("->");
          const wire = (type: string): RustType => ({ kind: "path", segments: ["Wire"], args: [path("api", type)] });
          commands.push(command(name, wire(request), wire(body.ident())));
          body.take(";");
        }
      }
      return commands;
    }
    // src-tauri, inventory.rs: `command, method, Request, Response`
    case "inventory_command": {
      const name = reader.ident();
      reader.take(",");
      reader.ident();
      reader.take(",");
      const request = reader.type();
      reader.take(",");
      return [command(name, request, reader.type())];
    }
    default: return [];
  }
}
