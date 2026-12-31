import { translate as tr } from "@/i18n";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Input } from "@/shared/ui/input";
import { requestConfirm } from "@/shared/utils/confirmService";
import { mappingStyles } from "@/shared/utils/mappingStyles";
import type { Connection, Group, Target } from "../api";
import { Add, ColumnChoice, Labeled, Remove, Tick } from "./controls";
import { blankTable, canLinkSource, directFollow, earlierRows, emptyPair, fixedPair, hasRemaining, mapQuestions, matchByName, memoryTable, named, questions, replace, sameColumn, sourceSections } from "./editing";
import { Matches, Pairs } from "./Mapping";
import { RememberEditor } from "./RememberEditor";
import { MarkColumns } from "./Sources";
import { TablePicker, useColumns, useTables } from "./tables";
import { Values } from "./ValueEditor";

export function RowEditor({ connection, group, target, readOnly, onChange }: {
  connection: Connection; group: Group; target: Target; readOnly: boolean; onChange: (group: Group) => void;
}) {
  const { entries } = useTables();
  const { table, pairs, on_seal = [], seal_date } = target;
  const index = group.targets.indexOf(target);
  const allFields = useColumns(table);
  const fields = allFields.filter(f => !f.readOnly && (!group.link_back || !sameColumn(f.column, group.link_back)));
  const sources = [connection.source, ...connection.groups.flatMap(part =>
    part.each ? [part.each.table, ...(part.through ?? []).map(c => c.table)] : [])];
  const line = useColumns(group.each?.table, group.through);
  const header = useColumns(connection.source);
  const sourceLink = target.source_link;
  const sourceLinks = header.filter(field => field.link === table.name && !field.readOnly && !field.copiedLink
    && !connection.groups.some(part => part.targets.some(other => other !== target && other.source_link
      && sameColumn(other.source_link.column, field.column)))).map(field => field.column);
  const conditions = [...line, ...header];
  const sections = sourceSections(connection.source, group, conditions, entries);
  const paths = group.targets.slice(index + 1).flatMap(later => entries.find(entry => entry.ref.id === later.table.id)
    ?.fields.filter(field => field.link === table.name).map(field => field.column) ?? []);
  const update = (patch: Partial<Target>) => onChange({ ...group,
    targets: replace(group.targets, index, { ...target, ...patch }),
  });

  return <Values.Provider value={{
    readOnly, source: connection.source, current: group.each?.table ?? connection.source, target: table,
    linkedRows: !!group.each_of, conditions, sections, earlier: earlierRows(connection, group, target),
    asks: questions(group), editQuestion: next => onChange(mapQuestions(group, ask => ask.key === next.key ? next : ask)),
  }}>
    <div className="@container min-w-0">
      <div className="grid min-w-0 items-start gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="min-w-0 space-y-2 @3xl:sticky @3xl:top-16">
          <h3 className="font-medium">{tr("connect-setup-mark")}</h3>
          <MarkColumns table={table} sections={sections} columns={fields.map(f => f.column)} pairs={pairs}
            onChange={pairs => update({ pairs })} />
        </section>
        <div className="min-w-0 space-y-3">
          <Labeled label={tr("connect-setup-one-row")}>
            <TablePicker sources={sources} label={tr("connect-setup-one-row")} table={table} onPick={async (next, columns) => {
              if (table.name && !await requestConfirm({ title: tr("connect-setup-change-table"),
                description: tr("connect-setup-reset-row"), destructive: true })) return;
              const label = !target.label || target.label === table.name ? next.name : target.label;
              const destinations = columns.filter(c => !c.readOnly).map(c => c.column);
              const byName = (name: string) => destinations.find(c => c.name === name) ?? named(next, name);
              const row = { ...target, table: next, label, find: [], reached_by: null, source_link: null, remember: null,
                on_seal: on_seal.map(p => ({ ...p, column: byName(p.column.name) })),
                seal_date: seal_date && byName(seal_date.name),
                pairs: matchByName(pairs.map(p => ({ ...p, column: named(next) })), destinations) };
              onChange({ ...group, label: group.label || label, link_back: group.main === target.key ? null : group.link_back,
                targets: replace(group.targets, index, row) });
            }} />
          </Labeled>
          {table.name && <>
            {canLinkSource(connection, group, target) && (sourceLinks.length > 0 || sourceLink) && (
              <Labeled label={tr("connect-setup-source-link", { source: connection.source.name, table: table.name })}>
                <div className="flex items-center gap-1">
                  <ColumnChoice label={tr("connect-setup-column")} columns={sourceLinks} selected={sourceLink?.column}
                    onChange={column => update({ source_link: { column, live_after_seal: false } })} />
                  {sourceLink && <Remove onClick={() => update({ source_link: null })} />}
                </div>
                {sourceLink && connection.seal_source && <Tick label={tr("connect-setup-live-after-seal")}
                  checked={sourceLink.live_after_seal}
                  onChange={live_after_seal => update({ source_link: { ...sourceLink, live_after_seal } })} />}
              </Labeled>
            )}
            <section className={mappingStyles.panel}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h4 className="min-w-0 break-words text-sm font-semibold">{tr("connect-setup-map", { table: table.name })}</h4>
                <Add label={tr("connect-setup-add-column")} onClick={() => update({ pairs: [...pairs, emptyPair(table)] })} />
              </div>
              <Pairs table={table} fields={fields} pairs={pairs} follow={connection.follow && target.can_create} onChange={pairs => update({ pairs })}
                allowRemaining={directFollow(connection, group, target) && !hasRemaining(group)}
                findOnly={pair => update({
                  pairs: pairs.filter(item => item !== pair),
                  find: [...target.find, { pairs: matchByName([{ column: pair.column, value: pair.value }], allFields.map(f => f.column)), only_when: [] }],
                })} />
            </section>
            <details className="rounded-lg border">
              <summary className="cursor-pointer px-3 py-2 font-medium">{tr("connect-setup-find")}</summary>
              <div className="space-y-3 px-3 pb-3">
                <Matches table={table} mapped={pairs} find={target.find} onChange={find => update({ find })} />
                <Tick label={tr("connect-setup-suggest-last")} checked={!!target.suggest_last}
                  onChange={suggest_last => update({ suggest_last })} />
                <Tick label={tr("connect-setup-create")} checked={target.can_create} onChange={can_create => update({ can_create })} />
              </div>
            </details>
            {connection.follow && <details className="rounded-lg border">
              <summary className="cursor-pointer px-3 py-2 font-medium">{tr("connect-setup-on-seal")}</summary>
              <div className="space-y-3 px-3 pb-3">
                <Pairs table={table} fields={fields.filter(f => !seal_date || !sameColumn(f.column, seal_date))}
                  pairs={on_seal} fixedOnly onChange={on_seal => update({ on_seal })} />
                <Add label={tr("connect-setup-add-column")} onClick={() => update({ on_seal: [...on_seal, fixedPair(table)] })} />
                <Labeled label={tr("connect-setup-seal-date")}>
                  <div className="flex items-center gap-1">
                    <ColumnChoice label={tr("connect-setup-column")} selected={seal_date} onChange={seal_date => update({ seal_date })}
                      columns={fields.filter(f => temporalInputType(f.type ?? "") === "date"
                        && !on_seal.some(p => sameColumn(p.column, f.column))).map(f => f.column)} />
                    {seal_date && <Remove onClick={() => update({ seal_date: null })} />}
                  </div>
                </Labeled>
              </div>
            </details>}
            <details className="rounded-lg border">
              <summary className="cursor-pointer px-3 py-2 font-medium">
                {tr("connect-setup-remember")}{target.remember?.table.name && <> · {target.remember.table.name}</>}
              </summary>
              <div className="space-y-3 px-3 pb-3">
                <Tick label={tr("connect-setup-remember")} checked={!!target.remember}
                  onChange={yes => update({ remember: yes ? memoryTable(target, blankTable(), false) : null })} />
                {target.remember && <RememberEditor target={target} memory={target.remember}
                  canLeaveOut={group.can_leave_out} onChange={remember => update({ remember })} />}
              </div>
            </details>
            <details className="rounded-lg border">
              <summary className="cursor-pointer px-3 py-2 font-medium">{tr("connect-setup-additional")}</summary>
              <div className="space-y-3 px-3 pb-3">
                <Labeled label={tr("connect-setup-row-name")}>
                  <Input aria-label={tr("connect-setup-row-name")} value={target.label} onChange={e => update({ label: e.target.value })} />
                </Labeled>
                {group.main !== target.key && <Labeled label={tr("connect-setup-reached")}>
                  <div className="flex items-center gap-1">
                    <ColumnChoice label={tr("connect-setup-column")} columns={paths} qualified selected={target.reached_by}
                      onChange={reached_by => update({ reached_by })} />
                    {target.reached_by && <Remove onClick={() => update({ reached_by: null })} />}
                  </div>
                </Labeled>}
              </div>
            </details>
          </>}
        </div>
      </div>
    </div>
  </Values.Provider>;
}
