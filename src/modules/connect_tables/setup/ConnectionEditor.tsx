import { useMemo } from "react";
import { ArrowRight, ArrowUp, ChevronRight, Plus, Table2, Trash2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { temporalInputType } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { requestConfirm } from "@/shared/utils/confirmService";
import { hasId } from "@/shared/utils/int64";
import type { Column, Connection, Group, Target } from "../api";
import { Add, Choose, ColumnChoice, Conditions, Labeled, Remove, Tick } from "./controls";
import { changeSource, hasRemaining, linePaths, linkedTableLabel, named, newTarget, nextKey, replace, sameColumn, type LinePath } from "./editing";
import { RowEditor } from "./RowEditor";
import { TablePicker, useColumns, useTables, type Field } from "./tables";

function YearDates({ columns, dates, onChange }: { columns: Field[]; dates: Column[]; onChange: (dates: Column[]) => void }) {
  const available = columns.filter(field => temporalInputType(field.type ?? "") === "date"
    && !dates.some(date => sameColumn(date, field.column))).map(field => field.column);
  if (!dates.length && !available.length) return null;
  return <Labeled label={tr("connect-setup-year-dates")}>
    <p className="text-xs text-muted-foreground">{tr("connect-setup-year-dates-help")}</p>
    <ol>
      {dates.map((date, i) => <li key={date.name} className="flex items-center gap-1">
        <span className="mr-auto min-w-0">{i + 1}. {date.name}</span>
        {i > 0 && <Button size="icon-sm" variant="ghost" aria-label={tr("builder-move-up", { name: date.name })}
          onClick={() => {
            const next = dates.slice();
            [next[i - 1], next[i]] = [next[i], next[i - 1]];
            onChange(next);
          }}><ArrowUp /></Button>}
        <Remove onClick={() => onChange(dates.filter((_, n) => n !== i))} />
      </li>)}
    </ol>
    {available.length > 0 && <ColumnChoice label={tr("connect-setup-add-year-date")} columns={available}
      onChange={column => onChange([...dates, column])} />}
  </Labeled>;
}

function LinkBack({ connection, group, onChange }: {
  connection: Connection; group: Group; onChange: (group: Group) => void;
}) {
  const main = group.targets.find(row => row.key === group.main)!;
  const from = group.each?.table ?? connection.source;
  const options = useColumns(main.table).filter(f => f.link === from.name && !f.readOnly
    && !main.pairs.some(pair => sameColumn(pair.column, f.column))).map(f => f.column);
  if (!main.table.name || main.table.global) return null;
  const link = group.link_back;
  const fresh = named(main.table);
  const selected = link ? hasId(link.id) ? options.find(c => sameColumn(c, link)) : fresh : undefined;
  return <Labeled label={tr("connect-setup-link-back", { table: main.table.name, source: from.name })}>
    <div className="flex flex-wrap items-center gap-1">
      <div className="min-w-0 flex-[1_1_10rem]">
        <Choose label={tr("connect-setup-column")} selected={selected} placeholder={link?.name} options={[...options, fresh]}
          text={choice => choice === fresh ? tr("connect-setup-new-column") : choice.name}
          onChange={link_back => onChange({ ...group, link_back })} />
      </div>
      {link && !hasId(link.id) && <Input className="h-8 flex-[1_1_10rem]" aria-label={tr("connect-setup-column-name")}
        placeholder={tr("connect-setup-column-name")} value={link.name}
        onChange={e => onChange({ ...group, link_back: named(main.table, e.target.value) })} />}
      {link && <Remove onClick={() => onChange({ ...group, link_back: null })} />}
    </div>
  </Labeled>;
}

function Part({ connection, group, onChange, onRemove, onFocusTarget }: {
  connection: Connection; group: Group; onChange: (group: Group) => void; onRemove: () => void;
  onFocusTarget: (key: string) => void;
}) {
  const { targets } = group;
  const multiple = targets.length > 1;
  function addRow(index: number) {
    const rows = targets.slice();
    const row = newTarget(connection);
    rows.splice(index, 0, row);
    onChange({ ...group, targets: rows });
    onFocusTarget(row.key);
  }

  return <details className="min-w-0">
    <summary className="cursor-pointer px-4 py-2 text-muted-foreground">{tr("connect-setup-additional")}</summary>
    <div className="space-y-3 px-4 pb-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-[1_1_12rem]">
          <Labeled label={tr("connect-setup-part-name")}>
            <Input aria-label={tr("connect-setup-part-name")} value={group.label}
              onChange={e => onChange({ ...group, label: e.target.value })} />
          </Labeled>
        </div>
        <Button size="sm" variant="ghost" onClick={onRemove}><Trash2 />{tr("connect-setup-remove-part")}</Button>
      </div>
      {!multiple ? !hasRemaining(group) && <Add label={tr("connect-setup-related")} onClick={() => addRow(0)} /> : <>
        {targets.map((target, i) => <div key={target.key} className="flex flex-wrap items-center gap-2">
          <span className="mr-auto font-medium">{target.label || target.table.name || tr("connect-setup-new-row")}</span>
          <Add label={tr("connect-setup-before")} onClick={() => addRow(i)} />
          <Remove onClick={() => {
            const rows = targets.filter(row => row !== target);
            if (target.key === group.main) {
              const main = rows[rows.length - 1];
              onChange({ ...group, targets: replace(rows, rows.length - 1, { ...main, reached_by: null }), main: main.key, link_back: null });
            } else onChange({ ...group, targets: rows });
          }} />
        </div>)}
        <Labeled label={tr("connect-setup-main")}>
          <Choose label={tr("connect-setup-main")} options={targets} text={row => row.label || row.table.name}
            selected={targets.find(row => row.key === group.main)} onChange={row => {
              if (row.key !== group.main) onChange({ ...group, main: row.key, link_back: null,
                targets: replace(targets, targets.indexOf(row), { ...row, reached_by: null }) });
            }} />
        </Labeled>
      </>}
      {!group.each_of && <>
        <Tick label={tr("connect-setup-leave-out")} checked={group.can_leave_out}
          onChange={can_leave_out => onChange({ ...group, can_leave_out })} />
        <LinkBack connection={connection} group={group} onChange={onChange} />
      </>}
    </div>
  </details>;
}

export function ConnectionEditor({ connection, onChange, editable, focused, onFocusTarget }: {
  connection: Connection; onChange: (connection: Connection) => void; editable: boolean;
  focused?: Target; onFocusTarget: (key: string) => void;
}) {
  const { source, groups } = connection;
  const columns = useColumns(source);
  const { entries } = useTables();
  const links = useMemo(() => linePaths(source, entries.flatMap(entry => entry.fields), connection.follow)
    .filter(path => !connection.follow || groups.length || path.each_of), [source, entries, connection.follow, groups.length]);
  const hasLinkedRows = groups.some(group => group.each_of);
  const remaining = groups.some(hasRemaining);
  const active = focused && groups.find(group => group.targets.includes(focused));
  function update(group: Group) {
    onChange({ ...connection, groups: replace(groups, groups.findIndex(g => g.key === group.key), group) });
  }
  function addPart(path?: LinePath) {
    const target = newTarget(connection);
    const part: Group = { key: nextKey("part", groups), label: "", each: path?.each, each_of: path?.each_of, through: path?.through,
      targets: [target], main: target.key, can_leave_out: false };
    onChange({ ...connection, groups: [...groups, part] });
    onFocusTarget(target.key);
  }

  return <div className={cn("grid min-w-0 gap-4", focused && "@5xl:grid-cols-[minmax(12rem,22%)_minmax(0,1fr)]")}>
    {!focused && <fieldset disabled={!editable} className="grid min-w-0 gap-3 @xl:grid-cols-2 @6xl:grid-cols-[1fr_1fr_1.5fr_1fr]">
      <Labeled label={tr("connect-setup-name")}>
        <Input aria-label={tr("connect-setup-name")} value={connection.name} onChange={e => onChange({ ...connection, name: e.target.value })} />
      </Labeled>
      <Labeled label={tr("connect-setup-source")}>
        <TablePicker label={tr("connect-setup-source")} table={source} onPick={async source => {
          if ((connection.conditions.length || groups.length) && !await requestConfirm({ title: tr("connect-setup-change-table"),
            description: tr("connect-setup-reset-source"), destructive: true })) return;
          onChange(changeSource({ ...connection, seal_source: false }, source));
        }} />
      </Labeled>
      {source.name && <>
        <Labeled label={tr("connect-setup-types")}>
          <Conditions source={source} columns={columns} conditions={connection.conditions}
            onChange={conditions => onChange({ ...connection, conditions })} />
        </Labeled>
        <YearDates columns={columns} dates={connection.year_dates} onChange={year_dates => onChange({ ...connection, year_dates })} />
        <label className="col-span-full flex items-center gap-2 text-sm">
          <Switch disabled={hasLinkedRows || remaining || !!connection.button} checked={!!connection.follow} onCheckedChange={follow => onChange({ ...connection, follow, seal_source: follow && connection.seal_source })} />
          {tr("connect-setup-follow")}
        </label>
        {connection.follow && (connection.seal_source || groups.some(g => g.targets.some(t => t.on_seal?.length))) && (
          <label className="col-span-full flex items-center gap-2 text-sm">
            <Switch checked={!!connection.seal_source} onCheckedChange={seal_source => onChange({ ...connection, seal_source })} />
            {tr("connect-setup-seal-source")}
          </label>
        )}
        {hasLinkedRows && <p className="col-span-full text-xs text-muted-foreground">{tr("connect-setup-follow-required")}</p>}
        {connection.button && <p className="col-span-full text-xs text-muted-foreground">
          {tr("connect-setup-button", { label: connection.button.label })}</p>}
      </>}
    </fieldset>}
    {source.name && <div className={cn("min-w-0 space-y-3", focused && "hidden @5xl:block")}>
      {!focused && <h2 className="text-base font-semibold">{tr("connect-setup-step-parts")}</h2>}
      {groups.map(group => <section key={group.key} className="min-w-0 divide-y rounded-lg border">
        <h3 className="flex items-center gap-2 rounded-t-lg bg-muted px-4 py-2 font-medium text-foreground">
          <Table2 className="size-4 shrink-0" />
          {!group.each ? tr("connect-setup-once") : group.each_of
            ? tr("connect-setup-each-linked", { table: linkedTableLabel(links, group.each, group.each_of), link: group.each_of.name })
            : group.through?.length
            ? tr("connect-setup-each-through", { table: group.each.table.name, parents: group.through.map(c => c.table.name).join(" → ") })
            : tr("connect-setup-each", { table: group.each.table.name })}
          {!focused && group.label && <> · {group.label}</>}
        </h3>
        {group.each_of && <p className="px-4 py-2 text-xs text-muted-foreground">{tr("connect-setup-linked-help")}</p>}
        {group.targets.map(target => {
          const match = target.find.map(rule => rule.pairs.map(p => p.column.name).join(" + ")).join(` ${tr("connect-setup-or")} `);
          const summary = target.remember?.table.name || match || target.pairs.map(p => p.column.name).filter(Boolean).join(", ");
          return <Button key={target.key} variant="ghost" aria-current={target === focused}
            className={cn("grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-none py-3 text-left whitespace-normal last:rounded-b-lg",
              target === focused && "bg-cursorline text-cursorline-foreground shadow-[inset_3px_0_0_var(--linenr-selected)]",
              !focused && "@3xl:grid-cols-[1fr_1fr_2fr_auto]")}
            onClick={() => onFocusTarget(target.key)}>
            <span className="font-semibold">{target.label || target.table.name || tr("connect-setup-new-row")}</span>
            <span className={cn("col-start-1 flex min-w-0 items-center gap-2 font-normal", !focused && "@3xl:col-auto")}>
              {!focused && <ArrowRight />}{target.table.name}
            </span>
            {!focused && <span className="col-start-1 font-normal text-muted-foreground @3xl:col-auto">{summary}</span>}
            <span className={cn("col-start-2 row-span-2 row-start-1 flex items-center gap-1", !focused && "@3xl:col-auto @3xl:row-auto")}>
              {!focused && <span className="hidden @3xl:inline">{tr("connect-setup-mapping")}</span>}<ChevronRight />
            </span>
          </Button>;
        })}
        {!focused && <fieldset className="min-w-0" disabled={!editable}>
          <Part group={group} connection={connection} onChange={update} onFocusTarget={onFocusTarget}
            onRemove={() => onChange({ ...connection, groups: groups.filter(item => item !== group) })} />
        </fieldset>}
      </section>)}
      {!focused && editable && !remaining && <div className="flex flex-wrap gap-2">
        <Add label={tr("connect-setup-add-record")} onClick={() => addPart()} />
        {links.length > 0 && <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline" className="h-auto min-h-8 max-w-full whitespace-normal"><Plus />{tr("connect-setup-add-lines")}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-[calc(100vw-2rem)]">
            {links.map((link, i) => <DropdownMenuItem key={i} onSelect={() => addPart(link)}>
              {link.each_of ? tr("connect-setup-linked", { table: linkedTableLabel(links, link.each, link.each_of), parent: link.parent!, link: link.each_of.name }) : <>
                {link.each.table.name}{link.through.length > 0 && ` (${link.through.map(c => c.table.name).join(" → ")})`}
                {" · "}{[link.each, ...link.through].map(c => c.name).join(" → ")}
              </>}
            </DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>}
    </div>}
    {active && focused && <fieldset disabled={!editable} className="min-w-0">
      <RowEditor key={focused.key} readOnly={!editable} connection={connection} group={active} target={focused} onChange={update} />
    </fieldset>}
  </div>;
}
