import type { Attribute, Field, Token, Variant } from "./rust.ts";

/** What serde does with a type, a field or a variant. A word without a value is `true`. */
export type Serde = Record<string, string | true>;

export function serdeOf(attributes: Attribute[]): Serde {
  const found: Serde = {};
  for (const attribute of attributes) {
    if (attribute.name !== "serde") continue;
    const tokens = attribute.tokens;
    for (let i = 0; i < tokens.length; i += 1) {
      const key = tokens[i].value;
      if (tokens[i + 1]?.value === "=") { found[key] = tokens[i + 2].value; i += 2; }
      else if (tokens[i + 1]?.value === "(") throw new Error(`line ${tokens[i].line}: serde(${key}(…)) is not understood`);
      else found[key] = true;
      if (tokens[i + 1] && tokens[i + 1].value !== ",") throw new Error(`line ${tokens[i].line}: serde(${attribute.text}) is not understood`);
      i += 1;
    }
  }
  return found;
}

/** The value of `name = …` in `#[prost(…)]`. */
export function prostOf(attributes: Attribute[], name: string): string | undefined {
  for (const attribute of attributes) {
    if (attribute.name !== "prost") continue;
    const at = attribute.tokens.findIndex((token: Token) => token.kind === "ident" && token.value === name);
    if (at >= 0) return attribute.tokens[at + 1]?.value === "=" ? attribute.tokens[at + 2].value : "";
  }
  return undefined;
}

export function derives(attributes: Attribute[], name: string): boolean {
  return attributes.some((attribute) => (attribute.name === "derive" || attribute.name === "cfg_attr")
    && attribute.tokens.some((token) => token.value === name));
}

const capital = (word: string) => word && word[0].toUpperCase() + word.slice(1);

/** As serde changes the case of a field, which is written in snake case. */
function fieldCase(name: string, rule: string): string {
  const pascal = name.split("_").map(capital).join("");
  switch (rule) {
    case "lowercase": case "snake_case": return name;
    case "UPPERCASE": case "SCREAMING_SNAKE_CASE": return name.toUpperCase();
    case "PascalCase": return pascal;
    case "camelCase": return pascal[0].toLowerCase() + pascal.slice(1);
    case "kebab-case": return name.replaceAll("_", "-");
    case "SCREAMING-KEBAB-CASE": return name.toUpperCase().replaceAll("_", "-");
    default: throw new Error(`the case ${rule} is not understood`);
  }
}

/** As serde changes the case of a variant. Every capital starts a word, so `NotATable` is `not_a_table`. */
function variantCase(name: string, rule: string): string {
  const snake = name.replace(/(?!^)([A-Z])/g, "_$1").toLowerCase();
  switch (rule) {
    case "PascalCase": return name;
    case "lowercase": return name.toLowerCase();
    case "UPPERCASE": return name.toUpperCase();
    case "camelCase": return name[0].toLowerCase() + name.slice(1);
    default: return fieldCase(snake, rule);
  }
}

export function fieldName(field: Field, rule: string | true | undefined): string {
  const own = serdeOf(field.attributes).rename;
  return typeof own === "string" ? own : typeof rule === "string" ? fieldCase(field.name, rule) : field.name;
}

export function variantName(variant: Variant, rule: string | true | undefined): string {
  const own = serdeOf(variant.attributes).rename;
  return typeof own === "string" ? own : typeof rule === "string" ? variantCase(variant.name, rule) : variant.name;
}
