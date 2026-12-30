import { translate as tr } from "@/i18n";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import type { MapGraph, MapNode, MapRow } from "./canvasTypes";
import type { mapData, MapTable, MapColumn, MapCursor } from "./data";
import {
  ROOT, MAX_NODES, MAX_EDGES, MAX_EXTRA_RELATIONS, branchId, fieldId, fieldRow, relationships, visibleColumn,
  type RecordData, type Relationship, type DisplayPart,
} from "./model";

export type Reader = typeof mapData;
export type Scope = {
  profile: string;
  table: string;
  metadataProfile: string;
  id: string;
  focus?: string;
  version?: string;
  root?: RecordData;
  suspended?: boolean;
  draft?: boolean;
  values: boolean;
  columnLimit: number;
  pageSize: number;
};
type PageRequest = { offset: number; cursor?: MapCursor };
export type BranchPlan = { expanded: Map<string, boolean>; pages: Map<string, PageRequest> };
export const initialPlan = (): BranchPlan => ({ expanded: new Map(), pages: new Map() });
export type Snapshot = {
  graph: MapGraph;
  types: Map<string, string>;
  labels: Map<string, DisplayPart[]>;
  expected: Map<string, string>;
  cursors: Map<string, { first: string; last: string; linkColumn: string }>;
  actions: Map<string, { path: string; expanded: boolean }>;
  pageSizes: Map<string, number>;
  limited: boolean;
  indexed: boolean;
};
type Connector = { local: string; remote?: string; output?: boolean };
type Visit = {
  path: string;
  table: string;
  profile: string;
  via: Connector[];
  ancestors: Map<string, string>;
  id?: string;
  version?: string;
  revision?: string;
  definitionOnly?: boolean;
  group?: { parentTable: string; parentId: string; link?: string };
};

/** Replacing a page or folding a branch forgets its descendants, including their record IDs. */
export function updatePlan(plan: BranchPlan, path: string, change: { expanded: boolean } | PageRequest): BranchPlan {
  const keep = ([key]: [string, unknown]) => !key.startsWith(path + "/");
  const pages = new Map([...plan.pages].filter(keep));
  const expanded = new Map([...plan.expanded].filter(keep));
  if ("offset" in change) pages.set(path, { ...change, offset: Math.max(0, change.offset) });
  else {
    expanded.set(path, change.expanded);
    pages.delete(path);
  }
  return { expanded, pages };
}

export function mapReadFailure(error: unknown) {
  return grpcErrorCode(error) === ConnectionErrorCode.PermissionDenied
    ? tr("record-map-denied") : tr("record-map-unavailable");
}

function indexCatalog(catalog: MapTable[]) {
  const tables = new Map(catalog.map(t => [t.table, t]));
  const incoming = new Map<string, Array<{ table: MapTable; link: string }>>();
  for (const table of catalog) for (const { column, target } of table.links) {
    const list = incoming.get(target) ?? [];
    list.push({ table, link: column });
    incoming.set(target, list);
  }
  return { tables, incoming };
}

/** Materialize just the paths in this plan. No recursion through records or eager child scans. */
export async function readGraph(
  scope: Scope, plan: BranchPlan, reader: Reader, signal: AbortSignal,
  onRoot?: (snapshot: Snapshot) => void,
): Promise<Snapshot> {
  const graph: MapGraph = { rootId: ROOT, nodes: [], edges: [] };
  const state: Snapshot = { graph, types: new Map(), actions: new Map(), pageSizes: new Map(), labels: new Map(),
    expected: new Map(), cursors: new Map(), limited: false, indexed: false };
  const { tables, incoming } = indexCatalog(await reader.catalog(scope.metadataProfile));
  signal.throwIfAborted();
  const visits: Visit[] = [{
    path: ROOT, profile: scope.profile, table: scope.table, ancestors: new Map(), via: [],
    id: scope.values ? scope.id : undefined, version: scope.values ? scope.version : undefined,
  }];
  let relationLists = 0;
  const wireKeys = new Set<string>();
  function wire(from: string, to: string) {
    if (graph.edges.length >= MAX_EDGES) { state.limited = true; return; }
    const key = JSON.stringify([from, to]);
    if (wireKeys.has(key)) return;
    wireKeys.add(key);
    graph.edges.push({ from, to });
  }
  function attach(via: Connector[], remote: (column?: string) => string | undefined) {
    for (const binding of via) {
      const other = remote(binding.remote);
      if (!other) continue;
      if (binding.output) wire(binding.local, other);
      else wire(other, binding.local);
    }
  }
  function schedule(visit: Visit, controls: MapRow[], auto = false) {
    const { path } = visit;
    const key = JSON.stringify([visit.profile, visit.table, visit.id, visit.version]);
    const cycle = !visit.group && visit.ancestors.get(key);
    if (cycle) {
      const node = graph.nodes.find(n => n.id === cycle);
      attach(visit.via, name => name ? node?.rows.find(r => r.id === fieldId(cycle, name))?.id : node?.rows[0]?.id);
      return;
    }
    const requested = plan.expanded.get(path) ?? auto;
    const expanded = requested && visits.length + relationLists < MAX_NODES;
    if (requested && !expanded) state.limited = true;
    for (const row of controls) {
      row.open = expanded ? "collapse" : "expand";
      state.actions.set(row.id, { path, expanded });
    }
    if (expanded) visits.push(visit);
  }

  async function group(visit: Visit, node: MapNode, columns: MapColumn[], target?: MapTable) {
    const request = visit.group!;
    const projections = [...new Set(visit.via.map(b => b.remote))];
    const byName = new Map(columns.map(c => [c.name, c]));
    const names = new Set<string>();
    for (const projection of projections) {
      if (!projection) continue;
      const column = byName.get(projection);
      if (!column) throw new Error("Missing projection");
      names.add(projection);
      if (column.currencyColumn && byName.has(column.currencyColumn)) names.add(column.currencyColumn);
    }
    const display = (target?.displayColumns ?? []).filter(key => byName.has(key) && !names.has(key)).slice(0, 2);
    for (const key of display) names.add(key);
    // A row-count aggregate can target a table with no display column.
    if (!names.size && columns.length) names.add(columns[0].name);
    const current = plan.pages.get(node.id);
    const page = await reader.children(visit.profile, request.parentTable, request.parentId, visit.table, [...names],
      current?.offset ?? 0, request.link, current?.cursor);
    signal.throwIfAborted();
    if (current?.cursor && current.cursor.linkColumn !== page.linkColumn) throw new Error("Map relationship changed");
    state.indexed = true;
    state.pageSizes.set(node.id, scope.pageSize);
    node.offset = page.offset;
    node.hasNext = page.hasMore;
    const end = page.offset + page.rows.length;
    const amount = page.total === null ? String(end) + "+" : page.total;
    node.subtitle = [projections.length === 1 && projections[0], tr("record-map-count", { count: amount })].filter(Boolean).join(" · ");
    if (page.rows.length) state.cursors.set(node.id, {
      first: page.rows[0].id, last: page.rows[page.rows.length - 1].id, linkColumn: page.linkColumn,
    });
    for (const item of page.rows) {
      const path = branchId(node.id, item.id);
      const controls: MapRow[] = [];
      const via: Connector[] = [];
      const label = display.flatMap(key => {
        const value = Object.hasOwn(item.data, key) && item.data[key];
        return value ? [{ type: byName.get(key)!.declared_type, value: value.length <= 96 ? value : value.slice(0, 96) + "…" }] : [];
      });
      for (const projection of projections) {
        const column = projection && byName.get(projection);
        const row: MapRow = column ? fieldRow(path + "/preview", column, item, false, state.types)
          : { id: fieldId(path + "/preview", ""), label: "" };
        // The lightweight page has no override or pin metadata. Only the expanded record can describe the formula.
        row.formula = undefined;
        row.label = "#" + item.id + (projection && projections.length > 1 ? " · " + projection : "");
        if (!controls.length && label.length) state.labels.set(row.id, label);
        node.rows.push(row);
        controls.push(row);
        attach(visit.via.filter(binding => binding.remote === projection), () => row.id);
        via.push({ local: row.id, remote: projection });
      }
      schedule({ path, table: node.title, profile: visit.profile, id: item.id, revision: item.revision,
        via, ancestors: visit.ancestors }, controls);
    }
    if (!page.rows.length) {
      const id = fieldId(node.id, "");
      node.rows.push({ id, label: tr("record-map-no-rows") });
      attach(visit.via, () => id);
    }
  }

  async function nextVisit(visit: Visit, relation: Relationship, via: Connector[], data: RecordData | undefined): Promise<Visit> {
    const { path, table, link } = relation;
    const profile = relation.profile || tables.get(table)?.profile || visit.profile;
    const next: Visit = { path, table, profile, via, ancestors: visit.ancestors };
    if (!data || !scope.values || relation.kind === "definition") return { ...next, definitionOnly: scope.values };
    if (relation.kind === "children") {
      if (!data.id || visit.version || profile !== visit.profile) return { ...next, definitionOnly: true };
      return { ...next, group: { parentId: data.id, parentTable: visit.table, link } };
    }
    const ref = link && Object.hasOwn(data.links, link) ? data.links[link] : undefined;
    if (relation.copiedColumn) {
      if (!plan.expanded.get(path) || !data.id || !data.revision || data.revision === "0" || visit.version ||
        (visit.path === ROOT && scope.draft) || ref?.blocked) return { ...next, definitionOnly: true };
      const copies = await reader.copies(visit.profile, visit.table, data.id, data.revision).catch(() => undefined);
      signal.throwIfAborted();
      const copy = copies && Object.hasOwn(copies, relation.copiedColumn) ? copies[relation.copiedColumn] : undefined;
      if (!copy || copy.manual || copy.table !== table || !copy.id || !copy.version) return { ...next, definitionOnly: true };
      return { ...next, id: copy.id, version: copy.version };
    }
    if (!ref || ref.blocked || !ref.id || ((visit.version || relation.copied) && !ref.version)) {
      return { ...next, definitionOnly: true };
    }
    return { ...next, id: ref.id, version: relation.copied || visit.version ? ref.version : undefined };
  }

  async function record(visit: Visit, node: MapNode, all: MapColumn[]) {
    const { path, profile, table, id, version } = visit;
    const preferred = path === ROOT ? scope.focus : visit.via.find(v => v.remote)?.remote;
    const first = Math.max(0, all.findIndex(c => c.name === preferred));
    const offset = plan.pages.get(path)?.offset ?? Math.floor(first / scope.columnLimit) * scope.columnLimit;
    const columns = all.slice(offset, offset + scope.columnLimit);
    node.offset = offset;
    node.hasNext = offset + columns.length < all.length;
    state.pageSizes.set(path, scope.columnLimit);
    let data: RecordData | undefined;
    let suspended = false;
    if (scope.values && path === ROOT && scope.root) {
      if (scope.root.id !== scope.id) throw new Error("Stale map root");
      data = scope.root;
      suspended = !!scope.suspended;
    } else if (id) {
      const loaded = await reader.row(profile, table, id, columns.map(c => c.name), version);
      signal.throwIfAborted();
      if (loaded.id !== id || (version && loaded.version !== version) ||
        (visit.revision && visit.revision !== "0" && loaded.revision !== visit.revision)) throw new Error("Stale row");
      data = loaded;
      suspended = !!loaded.lookupsSuspended;
    }
    visit.ancestors = new Map(visit.ancestors);
    visit.ancestors.set(JSON.stringify([profile, table, id, version]), path);
    node.subtitle = visit.definitionOnly ? tr("record-map-definition-only")
      : data?.id ? "#" + data.id + (version ? " · v" + version : "") : undefined;
    const manual = new Set(data?.overrides);
    const rows = new Map<string, MapRow>();
    for (const column of columns) {
      const row = fieldRow(path, column, data, manual.has(column.name), state.types);
      if (manual.has(column.name) && data?.expected && Object.hasOwn(data.expected, column.name)) {
        const expected = data.expected[column.name];
        state.expected.set(row.id, expected.length <= 1024 ? expected : expected.slice(0, 1024) + "…");
      }
      rows.set(column.name, row);
      node.rows.push(row);
    }
    const display = tables.get(table)?.displayColumns.find(key => rows.has(key));
    if (!node.rows.length) node.rows.push({ id: fieldId(path, ""), label: tr("record-map-unavailable") });
    attach(visit.via, key => key ? rows.get(key)?.id : (display && rows.get(display)?.id) || node.rows[0]?.id);
    const sources = relationships(path, columns, incoming.get(table) ?? [], manual, wire);
    // Ask for the selected result first, then a small neighborhood. Further expansion is explicit.
    const focused = (relation: Relationship) => relation.bindings.some(b => b.local === preferred);
    sources.sort((a, b) => Number(focused(b)) - Number(focused(a)));
    // High-degree tables retain a navigable incoming list without materializing every connection as a node.
    const reverse = sources.filter(source => !source.bindings.length);
    if (reverse.length > MAX_EXTRA_RELATIONS) {
      const listPath = branchId(path, "incoming");
      const anchor: MapRow = { id: listPath + ":header", label: tr("record-map-related") };
      const requested = plan.expanded.get(listPath) ?? path === ROOT;
      const open = requested && visits.length + relationLists < MAX_NODES;
      if (requested && !open) state.limited = true;
      anchor.open = open ? "collapse" : "expand";
      node.rows.push(anchor);
      state.actions.set(anchor.id, { path: listPath, expanded: open });
      if (open) {
        relationLists++;
        const start = plan.pages.get(listPath)?.offset ?? 0;
        const rows: MapRow[] = [];
        for (const relation of reverse.slice(start, start + MAX_EXTRA_RELATIONS)) {
          const entry = branchId(listPath, relation.table, relation.link);
          const row = { id: entry + ":label", label: [relation.table, relation.link].filter(Boolean).join(".") };
          rows.push(row);
          wire(row.id, anchor.id);
          const via = [{ local: row.id, remote: relation.link }];
          schedule(await nextVisit(visit, { ...relation, path: entry }, via, data), [row]);
        }
        graph.nodes.push({ id: listPath, title: tr("record-map-related"), rows, offset: start,
          hasNext: start + rows.length < reverse.length });
        state.pageSizes.set(listPath, MAX_EXTRA_RELATIONS);
      }
    }
    let extra = 0;
    let autoCount = 0;
    for (const relation of sources) {
      if (!relation.bindings.length && reverse.length > MAX_EXTRA_RELATIONS) continue;
      const controls = relation.bindings.flatMap(b => {
        const row = rows.get(b.local);
        return row && !row.open ? [row] : [];
      });
      const via = relation.bindings.map(b => ({ ...b, local: fieldId(path, b.local) }));
      if (!controls.length) {
        if (extra >= MAX_EXTRA_RELATIONS) { state.limited = true; continue; }
        extra++;
        const label = [relation.table, relation.projection || relation.link].filter(Boolean).join(".");
        const control = { id: relation.path + ":relation", label };
        controls.push(control);
        node.rows.push(control);
        if (!via.length) via.push({ local: control.id, remote: relation.link });
        else for (const b of via) {
          if (b.output) wire(b.local, control.id);
          else wire(control.id, b.local);
          b.local = control.id;
        }
      }
      const next = await nextVisit(visit, relation, via, suspended && relation.kind === "link" ? undefined : data);
      const auto = path === ROOT && autoCount < 3 && (!scope.values || !relation.copiedColumn)
        && (!next.group || focused(relation) || autoCount === 0);
      if (auto) autoCount++;
      schedule(next, controls, auto);
    }
  }

  for (const visit of visits) {
    signal.throwIfAborted();
    const node: MapNode = { id: visit.path, title: visit.table, rows: [] };
    graph.nodes.push(node);
    try {
      const columns = (await reader.columns(visit.profile, visit.table, scope.metadataProfile, tables.get(visit.table))).filter(visibleColumn);
      signal.throwIfAborted();
      if (visit.group) await group(visit, node, columns, tables.get(visit.table));
      else await record(visit, node, columns);
    } catch (error) {
      signal.throwIfAborted();
      if (visit.path === ROOT) throw error;
      const id = fieldId(visit.path, "");
      node.rows = [{ id, label: mapReadFailure(error) }];
      attach(visit.via, () => id);
    }
    if (visit.path === ROOT && visits.length > 1 && onRoot) {
      // Only the bounded root page and its optional incoming list exist here.
      // Neighbours will append ports, edges and actions to the working snapshot.
      signal.throwIfAborted();
      onRoot(structuredClone(state));
    }
  }
  signal.throwIfAborted();
  return state;
}
