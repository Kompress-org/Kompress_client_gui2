import { FluentResource, type FluentVariable } from "@fluent/bundle";

type TranslationArgs = Record<string, FluentVariable>;

// Stored failures carry the English message. Structured errors use the same
// lookup for the nested messages in their arguments.
export function serverMessages(plain: string, templates: string, translate: (key: string, args?: TranslationArgs) => string,
  formatUntil: (value: string) => string = (value) => value) {
  const serverMessageKeys = new Map(new FluentResource(plain).body.flatMap((message) =>
    typeof message.value === "string" ? [[message.value, message.id] as const] : []));
  const serverMessagePatterns = new FluentResource(templates).body.flatMap((message) => {
    if (!Array.isArray(message.value)) return [];
    const variables: string[] = [];
    let pattern = "^";
    let specificity = 0;
    for (const part of message.value) {
      if (typeof part === "string") {
        pattern += part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        specificity += part.length;
      }
      else if (part.type === "var") {
        variables.push(part.name);
        pattern += "([\\s\\S]*?)";
      } else return [];
    }
    // A wrapper made entirely of variables would match every stored sentence.
    if (!specificity) return [];
    return [{ key: message.id, variables, specificity, multiline: pattern.includes("\n"), pattern: new RegExp(pattern + "$") }];
  }).sort((left, right) => Number(right.key.startsWith("server-calculated-")) - Number(left.key.startsWith("server-calculated-"))
    || right.specificity - left.specificity);

  function translateMessageArgs(args: TranslationArgs, depth: number): TranslationArgs {
    return Object.fromEntries(Object.entries(args).map(([name, value]) => [name,
      typeof value !== "string" ? value
        : /^(detail\d*|label\d*|unit)$/.test(name) ? translateSystemMessage(value, depth + 1, name === "detail1" ? args.columnLabelKey : undefined)
        : name === "until" ? formatUntil(value)
        : value,
    ]));
  }

  function translateSystemMessage(message: string, depth = 0, columnLabelKey?: FluentVariable): string {
    if (depth > 8) return message;
    const multiline = message.includes("\n");
    const key = serverMessageKeys.get(message);
    if (key) return translate(key);
    for (const template of serverMessagePatterns) {
      if (multiline && !template.multiline) continue;
      const match = template.pattern.exec(message);
      if (!match) continue;
      const args = Object.fromEntries(template.variables.map((name, index) => [name, match[index + 1]]));
      // Only a withheld name has a system label. Public names are literal.
      if (typeof columnLabelKey === "string" && "column" in args) args.column = translate(columnLabelKey);
      return translate(template.key, translateMessageArgs(args, depth));
    }
    if (multiline) return message.split("\n").map((line) => translateSystemMessage(line, depth + 1)).join("\n");
    return message;
  }

  return { serverMessageKeys, translateMessageArgs, translateSystemMessage };
}
