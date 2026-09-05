import type { SteelCompletionItem, SteelEditorContext } from "./steelEditor";

const operations = ["add", "sub", "sum", "min", "max", "count", "count_distinct", "count_rows", "exists", "any", "all"];

function anchors(context: SteelEditorContext, target: string): string[] {
  const graph = new Map<string, Set<string>>();
  for (const [source, targets] of Object.entries(context.relationships ?? {})) {
    if (!graph.has(source)) graph.set(source, new Set());
    for (const destination of targets) {
      if (!graph.has(destination)) graph.set(destination, new Set());
      graph.get(source)!.add(destination);
      graph.get(destination)!.add(source);
    }
  }
  function path(start: string, end: string): [number, number] | undefined {
    const distance = new Map([[start, 0]]);
    const paths = new Map([[start, 1]]);
    const queue = [start];
    for (const table of queue) {
      for (const next of graph.get(table) ?? []) {
        const length = distance.get(table)! + 1;
        if (!distance.has(next)) {
          distance.set(next, length);
          paths.set(next, paths.get(table)!);
          queue.push(next);
        } else if (distance.get(next) === length) {
          paths.set(next, Math.min(2, paths.get(next)! + paths.get(table)!));
        }
      }
    }
    return distance.has(end) ? [distance.get(end)!, paths.get(end)!] : undefined;
  }
  return Object.keys(context.referenceTables ?? {}).flatMap((anchor) => {
    const sourcePath = path(context.currentTable ?? "", anchor);
    const targetPath = path(anchor, target);
    return sourcePath?.[1] === 1 && targetPath?.[1] === 1
      ? [{ anchor, distance: sourcePath[0] + targetPath[0], degree: graph.get(anchor)?.size ?? 0 }]
      : [];
  }).sort((a, b) => a.distance - b.distance || b.degree - a.degree || a.anchor.localeCompare(b.anchor)).map(({ anchor }) => anchor);
}

export function completeSteelReference(source: string, cursor: number, context: SteelEditorContext): SteelCompletionItem[] | undefined {
  const before = source.slice(0, cursor);
  const call = /@(sum|min|max|count|count_distinct|count_rows|exists|any|all)\(([^()]*)$/.exec(before);
  let start = cursor;
  let filter = "";
  let values: string[] = [];
  if (call) {
    const [, operation, argument] = call;
    start = cursor - argument.length;
    const via = argument.indexOf(" via ");
    if (via >= 0) {
      start += via + 5;
      filter = argument.slice(via + 5);
      values = anchors(context, argument.slice(0, via).split(".")[0]).map((anchor) => anchor + ")");
    } else if (argument.includes(".")) {
      const dot = argument.indexOf(".");
      start += dot + 1;
      filter = argument.slice(dot + 1);
      values = (context.referenceTables?.[argument.slice(0, dot)] ?? []).filter((column) => {
        const type = (column.type ?? "").toLowerCase();
        if (["sum", "min", "max"].includes(operation)) return ["int", "integer", "money"].includes(type) || type.startsWith("numeric");
        if (["any", "all"].includes(operation)) return ["bool", "boolean"].includes(type);
        return true;
      }).map((column) => column.name + " via ");
    } else {
      filter = argument;
      values = Object.keys(context.referenceTables ?? {}).filter((table) => table !== context.currentTable)
        .map((table) => table + (["count_rows", "exists"].includes(operation) ? " via " : "."));
    }
  } else {
    const token = /@[\p{L}\p{N}_.\[\]]*$/u.exec(before);
    if (!token) return undefined;
    filter = token[0];
    start = cursor - filter.length;
    const dot = filter.indexOf(".");
    if (dot >= 0) {
      const table = filter.slice(1, dot).split("[")[0];
      values = (table === context.currentTable ? context.columns ?? [] : context.referenceTables?.[table] ?? [])
        .map((column) => filter.slice(0, dot + 1) + (typeof column === "string" ? column : column.name));
    } else {
      values = [
        ...operations.map((operation) => "@" + operation + "("),
        ...(context.relationships?.[context.currentTable ?? ""] ?? []).map((table) => "@" + table + "."),
        ...(context.columns ?? []).map((column) => "@" + (typeof column === "string" ? column : column.name)),
      ];
    }
  }
  let end = cursor;
  while (end < source.length && /[\p{L}\p{N}_.\[\]]/u.test(source[end])) end++;
  return values.filter((value) => value.toLowerCase().includes(filter.toLowerCase())).map((value) => ({
    label: value,
    kind: "column",
    detail: "",
    insertText: value.endsWith(")") && source[end] === ")" ? value.slice(0, -1) : value,
    replacement: { start, end },
  }));
}
