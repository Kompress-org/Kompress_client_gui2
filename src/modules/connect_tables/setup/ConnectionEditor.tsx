import { Plus, Trash2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { Column, Connection, Group } from "../api";
import { Add, Choose, Conditions, Labeled, Remove, Tick } from "./controls";
import { named, newTarget, nextKey, replace, sameColumn } from "./editing";
import { RowEditor } from "./RowEditor";
import { useLineLinks } from "./Sources";
import { TablePicker, useColumns } from "./tables";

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
  const selected = link ? link.id ? options.find(c => sameColumn(c, link)) : fresh : undefined;
  return <Labeled label={tr("connect-setup-link-back", { table: main.table.name, source: from.name })}>
    <div className="flex flex-wrap items-center gap-1">
      <div className="min-w-0 flex-[1_1_10rem]">
        <Choose label={tr("connect-setup-column")} selected={selected} placeholder={link?.name} options={[...options, fresh]}
          text={choice => choice === fresh ? tr("connect-setup-new-column") : choice.name}
          onChange={link_back => onChange({ ...group, link_back })} />
      </div>
      {link && !link.id && <Input className="h-8 flex-[1_1_10rem]" aria-label={tr("connect-setup-column-name")}
        placeholder={tr("connect-setup-column-name")} value={link.name}
        onChange={e => onChange({ ...group, link_back: named(main.table, e.target.value) })} />}
      {link && <Remove onClick={() => onChange({ ...group, link_back: null })} />}
    </div>
  </Labeled>;
}

function Part({ connection, group, onChange, onRemove }: {
  connection: Connection; group: Group; onChange: (group: Group) => void; onRemove: () => void;
}) {
  const { targets } = group;
  const multiple = targets.length > 1;
  const title = group.each ? tr("connect-setup-each", { table: group.each.table.name }) : tr("connect-setup-once");
  function addRow(index: number) {
    const rows = targets.slice();
    rows.splice(index, 0, newTarget(connection));
    onChange({ ...group, targets: rows });
  }
  return <details className="min-w-0 rounded-xl border bg-card text-card-foreground shadow-sm" open>
    <summary className="cursor-pointer break-words p-3 font-semibold">
      {group.label || title}{group.label && <span className="ml-2 text-sm font-normal text-muted-foreground">{title}</span>}
    </summary>
    <div className="space-y-4 px-3 pb-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-[1_1_12rem]">
          <Labeled label={tr("connect-setup-part-name")}>
            <Input aria-label={tr("connect-setup-part-name")} value={group.label} placeholder={title}
              onChange={e => onChange({ ...group, label: e.target.value })} />
          </Labeled>
        </div>
        <Button size="sm" variant="ghost" onClick={onRemove}><Trash2 />{tr("connect-setup-remove-part")}</Button>
      </div>
      {targets.map((target, i) => <section key={target.key} className="space-y-2 border-t pt-3">
        {multiple && <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto min-w-0 break-words font-medium">{target.label || target.table.name || tr("connect-setup-one-row")}</h3>
          <Add label={tr("connect-setup-before")} onClick={() => addRow(i)} />
          <Remove onClick={() => {
            const rows = targets.filter(row => row !== target);
            if (target.key === group.main) {
              const main = rows[rows.length - 1];
              onChange({ ...group, targets: replace(rows, rows.length - 1, { ...main, reached_by: null }), main: main.key, link_back: null });
            } else onChange({ ...group, targets: rows });
          }} />
        </div>}
        <RowEditor connection={connection} group={group} target={target} onChange={onChange} />
      </section>)}
      <div className="space-y-3 border-t pt-3">
        {!multiple && <Add label={tr("connect-setup-related")} onClick={() => addRow(0)} />}
        {multiple && <Labeled label={tr("connect-setup-main")}>
          <Choose label={tr("connect-setup-main")} options={targets} text={row => row.label || row.table.name}
            selected={targets.find(row => row.key === group.main)} onChange={row => {
              if (row.key !== group.main) onChange({ ...group, main: row.key, link_back: null,
                targets: replace(targets, targets.indexOf(row), { ...row, reached_by: null }) });
            }} />
        </Labeled>}
        <Tick label={tr("connect-setup-leave-out")} checked={group.can_leave_out}
          onChange={can_leave_out => onChange({ ...group, can_leave_out })} />
        <LinkBack connection={connection} group={group} onChange={onChange} />
      </div>
    </div>
  </details>;
}

export function ConnectionEditor({ connection, onChange }: { connection: Connection; onChange: (connection: Connection) => void }) {
  const { source, groups } = connection;
  const columns = useColumns(source);
  const links = useLineLinks(source);
  function addPart(each?: Column) {
    const target = newTarget(connection);
    const part: Group = { key: nextKey("part", groups), label: "", each, targets: [target], main: target.key, can_leave_out: false };
    onChange({ ...connection, groups: [...groups, part] });
  }
  return <div className="@container space-y-4">
    <Card className="gap-3">
      <CardHeader><CardTitle>{tr("connect-setup-step-source")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 @lg:grid-cols-2">
          <Labeled label={tr("connect-setup-name")}>
            <Input aria-label={tr("connect-setup-name")} value={connection.name} onChange={e => onChange({ ...connection, name: e.target.value })} />
          </Labeled>
          <Labeled label={tr("connect-setup-source")}>
            <TablePicker label={tr("connect-setup-source")} table={source} onPick={async source => {
              if ((connection.conditions.length || groups.length) && !await requestConfirm({ title: tr("connect-setup-change-table"),
                description: tr("connect-setup-reset-source"), destructive: true })) return;
              onChange({ ...connection, source, conditions: [], groups: [] });
            }} />
          </Labeled>
        </div>
        {source.name && <Labeled label={tr("connect-setup-types")}>
          <Conditions source={source} columns={columns} conditions={connection.conditions}
            onChange={conditions => onChange({ ...connection, conditions })} />
        </Labeled>}
      </CardContent>
    </Card>
    {source.name && <>
      <h2 className="text-lg font-semibold">{tr("connect-setup-step-parts")}</h2>
      {groups.map((group, i) => <Part key={group.key} group={group} connection={connection}
        onChange={next => onChange({ ...connection, groups: replace(groups, i, next) })}
        onRemove={() => onChange({ ...connection, groups: groups.filter(item => item !== group) })} />)}
      <div className="flex flex-wrap gap-2">
        <Add label={tr("connect-setup-add-record")} onClick={() => addPart()} />
        {links.length > 0 && <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline"><Plus />{tr("connect-setup-add-lines")}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-[calc(100vw-2rem)]">
            {links.map((link, i) => <DropdownMenuItem key={i} onSelect={() => addPart(link)}>
              {link.table.name} · {link.name}
            </DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
    </>}
  </div>;
}
