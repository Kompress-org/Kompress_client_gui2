import { Reader, tokenize } from "./rust.ts";

export type Policy = { repeat: "never" | "read" | "session"; scope: "active" | "any"; signIn: "renewed" | "unheld" | "own" };
export type Registered = { name: string; path: string[]; feature: string | null; policy: Policy };

/** What a command gets that declares nothing, as `Policy::RESTRICTED` in the registry. */
export const RESTRICTED: Policy = { repeat: "never", scope: "active", signIn: "renewed" };

const WORDS: Record<string, Partial<Policy>> = {
  read: { repeat: "read" },
  session_read: { repeat: "session" },
  any_profile: { scope: "any" },
  unheld: { signIn: "unheld" },
  own_sign_in: { signIn: "own" },
};

/** Reads the `registry! { … }` of `src-tauri/src/commands/registry.rs`. */
export function readRegistry(source: string, file: string): Registered[] {
  const reader = new Reader(tokenize(source), file);
  while (!(reader.is("registry") && reader.is("!", 1) && reader.is("{", 2))) {
    if (reader.done) reader.fail("the registry is missing");
    reader.at += 1;
  }
  reader.at += 2;
  const body = reader.group();
  const commands: Registered[] = [];
  while (!body.done) {
    const cfg = body.attributes();
    const path = [body.ident()];
    while (body.skip("::")) path.push(body.ident());
    const name = body.skip("as") ? body.ident() : path.at(-1)!;
    const policy = { ...RESTRICTED };
    if (body.skip(":")) {
      do {
        const word = body.ident();
        const change = WORDS[word] ?? body.fail(`the policy ${word} is unknown`);
        for (const part of Object.keys(change) as (keyof Policy)[]) {
          if (policy[part] !== RESTRICTED[part]) body.fail(`${name} declares ${part} twice`);
        }
        Object.assign(policy, change);
      } while (body.skip(","));
    }
    body.take(";");
    if (commands.some((other) => other.name === name)) body.fail(`${name} is registered twice`);
    if (cfg.length > 1 || cfg[0] && !/^\(feature="\w+"\)$/.test(cfg[0].text)) body.fail(`the condition of ${name} is not understood`);
    commands.push({ name, path, feature: cfg[0] ? /"(\w+)"/.exec(cfg[0].text)![1] : null, policy });
  }
  return commands;
}
