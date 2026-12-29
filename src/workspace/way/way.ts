import type { RecordBuffer, WorkspaceState } from "../store";

type RecordTarget = { profile: string; table: string; id?: string; version?: string };
export type Step = { label: string; title?: string; to: string | RecordTarget };
export type Way = readonly Step[];
export type RecordWay = { id?: string; steps: Way };

type Row = Pick<RecordBuffer, "id" | "newRecord" | "way">;

export function wayOf({ id, newRecord, way }: Row) {
  return way && way.id === id && (id || newRecord) ? way.steps : undefined;
}

/** A new entry gets its own id on save. Moving off the row ends the way. */
export function wayAfterUpdate(row: Row & { saving: boolean }, update: Partial<Row>) {
  const steps = wayOf(row);
  if (!steps || !("id" in update) || row.id === update.id) return row.way;
  return row.newRecord && row.saving && update.id ? { id: update.id, steps } : undefined;
}

/** The record itself, without the page it came from. */
export function fromRecord({ profile, table, id, version }: RecordTarget, newLabel: string): Way {
  return [
    { label: profile, to: "/tables" },
    { label: table, to: { profile, table } },
    { label: id ? `#${id}` : newLabel, to: { profile, table, id, version } },
  ];
}

export function recordSteps(workspace: Pick<WorkspaceState, "recordBuffers" | "selectedProfile" | "activeRecordBufferKey">, newLabel: string): { steps: Way; phoneBack: number } | undefined {
  const visible = workspace.recordBuffers.filter(buffer => buffer.profile === "global" || buffer.profile === workspace.selectedProfile);
  const active = visible.find(buffer => buffer.key === workspace.activeRecordBufferKey) ?? visible[0];
  if (!active) return;
  const { profile, table, id, version, label } = active;
  const detail = version ? `v${version}` : label;
  const way = wayOf(active);
  const before = way ?? [{ label: profile, to: "/tables" }];
  return {
    steps: [...before, { label: table, to: "/record" },
      { label: id ? `#${id}${detail ? ` · ${detail}` : ""}` : newLabel, to: "/record" }],
    phoneBack: way ? before.length - 1 : before.length,
  };
}

export function pageSteps(page: Way, from?: Way) {
  const steps = from ? [...from, page[page.length - 1]] : page;
  return { steps, phoneBack: steps.length - 2 };
}
