import { canonicalTableName } from "../../tables/lib/tableNames.ts";
import type { TextTemplateAttachment } from "../api";

export type TextSourceTable = {
  name: string;
  profileName?: string;
  // A module's own table. A name can go on through it, but not start there.
  linkOnly?: boolean;
  // A shared table that its module issues documents from, so a name can start there too.
  // The document belongs to a main table, a list only repeats inside it.
  issued?: "main" | "list";
  rowDisplay?: string[];
  columns: Array<{ name: string; fieldType: string; linkTarget?: string; linkedValue?: { link_column: string; source_column: string } }>;
};

export function textColumnPath(table: string, column: string): string {
  const name = /[.":]/.test(column) ? JSON.stringify(column) : column;
  return `${table}.${name}`;
}

export function pathSegments(fieldPath: string): string[] {
  const segments: string[] = [];
  let tail = fieldPath;
  while (tail) {
    const quoted = /^"(?:[^"\\]|\\.)*"/.exec(tail)?.[0];
    const dot = tail.indexOf(".");
    const end = quoted?.length ?? (dot < 0 || dot === tail.length - 1 ? tail.length : dot);
    segments.push(quoted ? JSON.parse(quoted) : tail.slice(0, end));
    tail = tail.slice(end + 1);
  }
  return segments;
}

export function collectionScopes(fieldPath: string): string[] {
  const scopes: string[] = [];
  const prefix: string[] = [];
  for (const segment of pathSegments(fieldPath)) {
    prefix.push(segment);
    if (segment.endsWith("[]")) scopes.push(prefix.join("."));
  }
  return scopes;
}

export function fieldScope(fieldPath: string): string {
  return collectionScopes(fieldPath).at(-1) ?? "";
}

export function parentScope(scope: string): string | null {
  if (!scope) return null;
  return collectionScopes(scope.slice(0, -2)).at(-1) ?? "";
}

export type ExistingTextTables = {
  kind: "existing";
  root: string;
  lists: { scope: string; table: string; parent: string; links: string[] }[];
};

export type TableMatch = ExistingTextTables
  | { kind: "link"; path: string; use: string }
  | { kind: "unknown"; path: string }
  | { kind: "shared"; table: string; path: string }
  | { kind: "mixed"; path: string; table: string }
  | { kind: "noParent"; scope: string }
  | { kind: "noLink"; scope: string; table: string; parent: string };

// A table of the profile itself comes before a shared one with the same name.
export function startTable(tables: TextSourceTable[], name: string, profile: string) {
  const named = tables.filter((table) => table.name === name && !table.linkOnly);
  return named.find((table) => table.profileName === profile) ?? named.find((table) => table.issued);
}

export function matchTextTemplateTables(fields: string[], profile: string, tables: TextSourceTable[], collections: string[] = []): TableMatch {
  const scopes = new Map<string, TextSourceTable>();
  for (const path of fields) {
    const scope = fieldScope(path);
    const relative = scope ? path.slice(scope.length + 1) : path;
    const [name, column] = pathSegments(relative);
    const table = startTable(tables, name, profile);
    if (!table && tables.some(candidate => candidate.name === name && !candidate.linkOnly && candidate.profileName && candidate.profileName !== profile)) {
      return { kind: "shared", table: name, path };
    }
    if (!table?.columns.some((item) => item.name === column) || textSourceRoute(tables, relative, profile)?.kind === "invalid") {
      return { kind: "unknown", path };
    }
    if (table.issued && (table.issued === "list") !== Boolean(scope)) return { kind: "unknown", path };
    const previous = scopes.get(scope);
    if (previous && previous.name !== name) return { kind: "mixed", path, table: previous.name };
    const use = columnBehindLink(tables, relative, table);
    if (use !== null) return { kind: "link", path: relative, use };
    scopes.set(scope, table);
  }
  const root = scopes.get("");
  if (!root) return { kind: "noParent", scope: scopes.keys().next().value ?? "" };
  const unbound = collections.find((scope) => !scopes.has(scope));
  if (unbound) return { kind: "unknown", path: unbound };
  const lists: ExistingTextTables["lists"] = [];
  for (const [scope, table] of scopes) {
    if (!scope) continue;
    const parent = scopes.get(parentScope(scope) ?? "");
    if (!parent) return { kind: "noParent", scope };
    const links = linksTo(table, parent);
    if (!links.length) return { kind: "noLink", scope, table: table.name, parent: parent.name };
    lists.push({ scope, table: table.name, parent: parent.name, links });
  }
  return { kind: "existing", root: root.name, lists };
}

function linksTo(table: TextSourceTable, parent: TextSourceTable) {
  return table.columns.filter((column) => column.linkTarget &&
    canonicalTableName(column.linkTarget) === canonicalTableName(parent.name)).map((column) => column.name);
}

export function textTemplateAttachment(match: ExistingTextTables, choices: Record<string, string>, saved?: TextTemplateAttachment): TextTemplateAttachment | undefined {
  if (saved && !matchesSavedTables(match, saved)) return;
  const lists: TextTemplateAttachment["lists"] = [];
  for (const { scope, table, links } of match.lists) {
    const previous = saved?.lists.find((list) => list.collection_path === scope);
    const link = previous?.parent_link ?? (links.length === 1 ? links[0] : choices[scope]);
    if (!links.includes(link)) return;
    lists.push({ collection_path: scope, table_name: table, parent_link: link });
  }
  return { root_table: match.root, lists };
}

export function matchesSavedTables(match: ExistingTextTables, saved: TextTemplateAttachment): boolean {
  return match.root === saved.root_table && match.lists.every(({ scope, table, links }) => {
    const previous = saved.lists.find((list) => list.collection_path === scope);
    return !previous || (previous.table_name === table && links.includes(previous.parent_link));
  });
}

// The first list that the new text reads from another table than the attached one.
export function changedList(match: ExistingTextTables, saved: TextTemplateAttachment) {
  for (const { scope, table } of match.lists) {
    const previous = saved.lists.find((list) => list.collection_path === scope)?.table_name;
    if (previous && previous !== table) return { scope, table, saved: previous };
  }
}

// The tables a name can start from. An attached template reads one table outside
// its lists, where the scope is empty, and one in each list.
export function startTables(tables: TextSourceTable[], profile: string, attachment?: TextTemplateAttachment, scope = ""): TextSourceTable[] {
  const start = tables.filter((table) => !table.linkOnly);
  if (!attachment) return start;
  const own = start.filter((table) => startTable(tables, table.name, profile) === table);
  const name = scope ? attachment.lists.find((list) => list.collection_path === scope)?.table_name : attachment.root_table;
  if (name) return own.filter((table) => table.name === name);
  const parents = startTables(tables, profile, attachment, parentScope(scope) ?? "");
  return own.filter((table) => parents.some((parent) => linksTo(table, parent).length));
}

// Whether a template attached to these tables can read this name.
export function attachableField(tables: TextSourceTable[], profile: string, start: TextSourceTable[], relative: string): boolean {
  return start.some((table) => table.name === pathSegments(relative)[0])
    && matchTextTemplateTables([relative], profile, tables).kind === "existing";
}

export function textColumnCompletion(tables: TextSourceTable[], partial: string, start = tables) {
  const root = start.find((candidate) => partial.startsWith(candidate.name + "."));
  if (!root) return null;
  let table: TextSourceTable = root;
  let prefix = table.name;
  while (true) {
    const link = table.columns.find((column) =>
      column.linkTarget && partial.startsWith(textColumnPath(prefix, column.name) + "."));
    if (!link) {
      const columns = [];
      for (const column of table.columns) {
        const path = textColumnPath(prefix, column.name);
        // A link alone prints only a number, so its name has to go on.
        if (!column.linkTarget) columns.push({ name: column.name, path, target: "" });
        else if (linkedTable(tables, table, column.name)) columns.push({ name: column.name + ".", path: path + ".", target: column.linkTarget });
      }
      return { table, prefix, columns };
    }
    const target = linkedTable(tables, table, link.name);
    if (!target) return null;
    prefix = textColumnPath(prefix, link.name);
    table = target;
  }
}

function linkedTable(tables: TextSourceTable[], table: TextSourceTable, column: string) {
  const link = table.columns.find((candidate) => candidate.name === column)?.linkTarget;
  if (!link) return;
  const targets = tables.filter((candidate) => canonicalTableName(candidate.name) === canonicalTableName(link));
  return targets.find((candidate) => candidate.profileName === table.profileName) ?? targets[0];
}

// A link holds only the number of a record. Offer the column that names it,
// or an empty text when no such column is known here.
function columnBehindLink(tables: TextSourceTable[], relative: string, root: TextSourceTable): string | null {
  const names = pathSegments(relative);
  const parents = names.slice(1, -1);
  const follow = (start: TextSourceTable | undefined, steps: string[]) =>
    steps.reduce((table, step) => table && linkedTable(tables, table, step), start);
  const table = follow(root, parents);
  const column = table?.columns.find((candidate) => candidate.name === names.at(-1));
  if (!column?.linkTarget) return null;
  const via = column.linkedValue;
  for (const steps of via ? [[via.link_column, via.source_column], [via.link_column]] : [[column.name]]) {
    const target = follow(table, steps);
    const label = target?.rowDisplay?.find((name) => target?.columns.some((item) => item.name === name && !item.linkTarget));
    if (label) return [...parents, ...steps, label].reduce((path, name) => textColumnPath(path, name), names[0]);
  }
  return "";
}

export function textSourceRoute(tables: TextSourceTable[], relative: string, profile?: string) {
  const [name, ...columns] = pathSegments(relative);
  const root = profile ? startTable(tables, name, profile) : tables.find((candidate) => candidate.name === name && !candidate.linkOnly);
  if (!root || columns.length < 2) return null;
  let table: TextSourceTable = root;
  const steps: Array<{ column: string; target: TextSourceTable }> = [];
  for (const column of columns.slice(0, -1)) {
    const target = linkedTable(tables, table, column);
    if (!target) return { kind: "invalid" as const };
    steps.push({ column, target });
    table = target;
  }
  const leaf = columns.at(-1)!;
  if (!table.columns.some((column) => column.name === leaf)) return { kind: "invalid" as const };
  return { kind: "linked" as const, table: name, column: leaf, steps };
}

export function linkedParentPath(tag: { path: string; relative: string; link: { table: string } | null }): string | null {
  if (!tag.link) return null;
  return tag.path.slice(0, -tag.relative.length) + tag.link.table;
}

export function hasInvoiceRenderFunction(source: string): boolean {
  return /#let\s+kompress_render\s*\(/m.test(source);
}

export type SavedField = {
  field_path: string;
  column_name: string;
  source_table_name: string;
  source_column_name: string;
};

// A valid path by name may still point at a different column in this profile.
export function customField(binding: SavedField) {
  const scope = fieldScope(binding.field_path);
  const [, column, source = ""] = pathSegments(scope ? binding.field_path.slice(scope.length + 1) : binding.field_path);
  return column !== binding.column_name || source !== binding.source_column_name;
}

export type FieldBinding = SavedField & { collection_path: string; module_role: null };

// One choice of where a template reads from. `named` is what the names in the template
// lead to, `saved` what the profile uses now.
export type Connection = {
  kind: "table" | "link" | "field";
  key: string;
  label: string;
  options: { value: string; label: string }[];
  value: string;
  fixed: boolean;
  named?: string;
  saved?: string;
};

// A template path belongs to the design. Its column and collection names can
// differ for every installation, including on tables another design created.
export function attachmentMapping(fields: string[], tables: TextSourceTable[], profile: string,
  choices: Record<string, string>, suggestedRoot: string, saved?: TextTemplateAttachment, savedFields?: SavedField[],
  { bound = [], keepTables = true }: { bound?: string[]; keepTables?: boolean } = {}) {
  const sources = tables.filter(table => startTable(tables, table.name, profile) === table);
  const selected = new Map<string, TextSourceTable>();
  const lists: TextTemplateAttachment["lists"] = [];
  const controls: Connection[] = [];
  const bindings: FieldBinding[] = [];
  function choose(control: Omit<Connection, "value" | "fixed">, suggestion?: string) {
    const fixed = keepTables && control.kind !== "field" && control.saved !== undefined;
    const wanted = fixed ? control.saved : choices[control.key] ?? suggestion;
    const value = control.options.find(option => option.value === wanted)?.value ?? "";
    controls.push({ ...control, value, fixed });
    return value;
  }
  const names = (values: string[]) => values.map(value => ({ value, label: value }));
  for (const scope of ["", ...new Set(fields.flatMap(collectionScopes))]) {
    const parent = selected.get(parentScope(scope) ?? "");
    const available = sources.filter(item => scope
      ? item.issued !== "main" && parent && linksTo(item, parent).length > 0
      : item.issued !== "list");
    const own = fields.filter(field => fieldScope(field) === scope)
      .map(path => ({ path, relative: scope ? path.slice(scope.length + 1) : path }));
    const list = saved?.lists.find(list => list.collection_path === scope);
    const previous = scope ? list?.table_name : saved?.root_table;
    const named = own.map(({ relative }) => pathSegments(relative)[0]).find(name => available.some(item => item.name === name));
    // New text that starts from another table than the saved one leaves the choice to the person.
    const moved = previous && named && previous !== named && !own.some(({ path }) => bound.includes(path));
    const only = available.length === 1 ? available[0].name : undefined;
    const tableName = choose({ kind: "table", key: JSON.stringify([scope, parent?.name]), label: scope, options: names(available.map(item => item.name)), named, saved: previous },
      moved ? undefined : previous ?? named ?? (scope ? only : suggestedRoot));
    const table = available.find(item => item.name === tableName);
    if (!table) continue;
    selected.set(scope, table);
    if (scope && parent) {
      const links = linksTo(table, parent);
      const kept = previous === tableName ? list?.parent_link : undefined;
      const link = choose({ kind: "link", key: JSON.stringify([scope, parent.name, tableName]), label: tableName + " → " + parent.name, options: names(links), saved: kept },
        kept && links.includes(kept) ? kept : links.length === 1 ? links[0] : undefined);
      lists.push({ collection_path: scope, table_name: tableName, parent_link: link });
    }
    const columns = table.columns.flatMap(column => {
      const option = (source = "", leaf = "") => ({
        value: JSON.stringify([column.name, source, leaf]),
        label: leaf ? column.name + " → " + source + "." + leaf : column.name,
        column_name: column.name, source_table_name: source, source_column_name: leaf,
      });
      if (!column.linkTarget) return [option()];
      const target = linkedTable(tables, table, column.name);
      return target?.columns.filter(item => !item.linkTarget).map(item => option(target.name, item.name)) ?? [];
    });
    const find = (name?: string, leaf = "") => columns.find(item => item.column_name === name && item.source_column_name === leaf);
    for (const { path, relative } of own) {
      const parts = pathSegments(relative);
      const qualified = parts[0] === tableName;
      // Only the names lead through more than one link. A picked column is one link away at most.
      const far = qualified && parts.length > 3 && textSourceRoute(tables, relative, profile)?.kind === "linked";
      const byName = far ? path : qualified && parts.length < 4 ? find(parts[1], parts[2])?.value : undefined;
      const custom = savedFields?.find(field => field.field_path === path);
      const suggestion = custom ? columns.find(item => item.column_name === custom.column_name
        && item.source_table_name === custom.source_table_name && item.source_column_name === custom.source_column_name)?.value
        : qualified ? byName : (find(parts.join(".")) ?? find(parts.at(-2), parts.at(-1)) ?? find(parts.at(-1)))?.value;
      const value = choose({
        kind: "field", key: JSON.stringify(["field", path, tableName]), label: path, named: byName, saved: bound.includes(path) ? suggestion : undefined,
        options: far ? [{ value: path, label: parts.slice(1).join(" → ") }, ...columns] : columns,
      }, suggestion);
      const column = columns.find(item => item.value === value);
      if (column) bindings.push({
        field_path: path, collection_path: scope, column_name: column.column_name, module_role: null,
        source_table_name: column.source_table_name, source_column_name: column.source_column_name,
      });
    }
  }
  const root = selected.get("");
  const existingTables = fields.length && root && controls.every(control => control.kind === "field" || control.value)
    ? { root_table: root.name, lists } : undefined;
  const mapping = existingTables && bindings.length === fields.length
    ? { tables: [], fieldBindings: bindings, existingTables }
    : undefined;
  return { controls, existingTables, mapping };
}
