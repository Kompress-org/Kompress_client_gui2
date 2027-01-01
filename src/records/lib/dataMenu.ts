import { canPinLinkedColumn, linkedRowSnapshot, type TargetTableFormatter } from "./linkedRowInfo.ts";
import { fieldKey, type DataMenuField, type DataMenuPreference } from "./recordViewPreference.ts";
import type { FieldDefinition, FormStateShape } from "./state.ts";
import type { FieldView } from "./recordEditorHelpers.ts";

export const DataMenuItemKind = { LinkedColumn: 1, Column: 2 } as const;

export function parseTableUiHelper(raw: unknown) {
  const defaults = new Map<string, { field: DataMenuField; label?: string }>();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;
  const items = Array.isArray(obj.data_menu) ? obj.data_menu : obj.dataMenu;
  if (!Array.isArray(items)) return defaults;
  for (const entry of items) {
    if (!entry || typeof entry !== "object") continue;
    const label = typeof entry.label === "string" ? entry.label.trim() || undefined : undefined;
    let field: DataMenuField;
    if (entry.kind === DataMenuItemKind.LinkedColumn) {
      const linkColumn = String(entry.link_column ?? entry.linkColumn ?? "").trim();
      const column = String(entry.source_column ?? entry.sourceColumn ?? "").trim();
      if (!linkColumn || !column) continue;
      field = { linkColumn, column };
    } else if (entry.kind === DataMenuItemKind.Column && typeof entry.column === "string" && entry.column.trim()) {
      field = { column: entry.column.trim() };
    } else continue;
    const key = fieldKey(field);
    if (!defaults.has(key)) defaults.set(key, { field, label });
  }
  return defaults;
}

/** Preferences store field identities only. Labels, permissions and values always come from the current record. */
export function dataMenuLayout(
  helper: unknown,
  preference: DataMenuPreference | undefined,
  save: (next: DataMenuPreference | undefined) => void,
) {
  const defaults = parseTableUiHelper(helper);
  const hidden = new Map(preference?.hidden.map((field) => [fieldKey(field), field] as const));
  const visible = new Map(preference?.order.map((field) => [fieldKey(field), field] as const));
  // Include new blueprint defaults without resurrecting fields the user chose to hide.
  for (const [key, { field }] of defaults) {
    if (!hidden.has(key)) visible.set(key, field);
  }
  const pins = [...visible.values()];
  return {
    pins,
    customized: !!preference,
    reset: () => save(undefined),
    label: (field: DataMenuField) => defaults.get(fieldKey(field))?.label,
    isDefault: (field: DataMenuField) => defaults.has(fieldKey(field)),
    isPinned: (field: DataMenuField) => visible.has(fieldKey(field)),
    toggle(field: DataMenuField) {
      const key = fieldKey(field);
      const next = new Map(visible);
      const nextHidden = new Map(hidden);
      if (next.delete(key)) {
        if (defaults.has(key)) nextHidden.set(key, field);
      } else {
        next.set(key, field);
        nextHidden.delete(key);
      }
      save(next.size || nextHidden.size ? { order: [...next.values()], hidden: [...nextHidden.values()] } : undefined);
    },
    swap(first: DataMenuField, second: DataMenuField) {
      const order = [...pins];
      const a = order.findIndex((pin) => fieldKey(pin) === fieldKey(first));
      const b = order.findIndex((pin) => fieldKey(pin) === fieldKey(second));
      if (a < 0 || b < 0) return;
      [order[a], order[b]] = [order[b], order[a]];
      save({ order, hidden: [...hidden.values()] });
    },
  };
}

export type DataMenuLayout = ReturnType<typeof dataMenuLayout>;

export function canPinField(def: FieldDefinition) {
  return !def.dataType.toLowerCase().includes("password");
}

export type DataMenuItem = {
  field: DataMenuField;
  label: string;
  source: string;
  value: string;
  changed?: boolean;
  status?: "unavailable" | "restricted" | "deleted";
};

type DataMenuSource = { title: string; fields: DataMenuItem[] };

/** Read the same formatted values as the form and Field info. Only expand other links while picking. */
export function dataMenuItems(
  form: FormStateShape,
  views: readonly Pick<FieldView, "def" | "displayValue" | "linkDisplay" | "value">[],
  formatter: TargetTableFormatter,
  menu: DataMenuLayout,
  picking: boolean,
) {
  const sources: DataMenuSource[] = [];
  const own: DataMenuSource = { title: form.tableName, fields: [] };
  const pinned = new Map<string, DataMenuItem>();
  const byLink = new Map<string, string[]>();
  for (const { column, linkColumn } of menu.pins) {
    if (linkColumn) {
      const columns = byLink.get(linkColumn) ?? [];
      columns.push(column);
      byLink.set(linkColumn, columns);
    }
  }
  function add(source: DataMenuSource, item: DataMenuItem) {
    if (menu.isPinned(item.field)) pinned.set(fieldKey(item.field), item);
    else if (picking) source.fields.push(item);
  }
  for (const view of views) {
    const { def } = view;
    if (!canPinField(def)) continue;
    const field = { column: def.dataKey };
    if (picking || menu.isPinned(field)) {
      add(own, {
        field, label: menu.label(field) ?? def.originalDisplayName,
        source: form.tableName, value: view.linkDisplay || view.displayValue,
      });
    }
    const pinnedColumns = byLink.get(def.dataKey) ?? [];
    if (!def.isLink || (!picking && !pinnedColumns.length)) continue;
    const table = def.linkTargetTable ?? def.columnInfo?.link_target ?? def.originalDisplayName;
    const snapshot = linkedRowSnapshot(form, def, formatter);
    const status = snapshot?.status;
    const unavailable = status === "restricted" || status === "deleted" || status === "unavailable" ? status : undefined;
    const values = new Map(snapshot?.columns.map((col) => [col.column, col] as const));
    const group: DataMenuSource = { title: table, fields: [] };
    const columns = new Set(pinnedColumns);
    if (picking && !unavailable) {
      for (const name of snapshot ? values.keys() : formatter.tableColumns?.(table) ?? []) columns.add(name);
    }
    for (const column of columns) {
      if (!canPinLinkedColumn(table, column, formatter)) continue;
      const field = { linkColumn: def.dataKey, column };
      const entry = values.get(column);
      add(group, {
        field, label: menu.label(field) ?? column, source: table,
        value: entry?.value ?? (!snapshot && view.value ? "…" : ""),
        changed: entry?.changed, status: unavailable,
      });
    }
    if (group.fields.length) sources.push(group);
  }
  if (own.fields.length) sources.push(own);
  const pins = menu.pins.flatMap((field) => pinned.get(fieldKey(field)) ?? []);
  return { pins, sources };
}
