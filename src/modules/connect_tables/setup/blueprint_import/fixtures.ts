import type { Column, Connection, Group, Pair, Table, Target, Value } from "../../api";

// Ids as in this profile. A file carries the same names with no ids.
export const table = (name: string, id = 0): Table => ({ id, name, global: false });
export const column = (owner: Table, name: string, id = 0): Column => ({ table: owner, id, name });
export const source = (from: Column): Value => ({ kind: { Source: from } });
export const pair = (to: Column, value: Value): Pair => ({ column: to, value });
export const row = (key: string, own: Table, patch: Partial<Target> = {}): Target => (
  { key, label: "", table: own, find: [], pairs: [], can_create: true, ...patch });
export const part = (key: string, targets: Target[], patch: Partial<Group> = {}): Group => (
  { key, label: "", targets, main: targets[targets.length - 1].key, can_leave_out: false, ...patch });
export const connection = (from: Table, groups: Group[], patch: Partial<Connection> = {}): Connection => (
  { profile: "year", name: "Issue", revision: 4, source: from, conditions: [], groups, year_dates: [], ...patch });
