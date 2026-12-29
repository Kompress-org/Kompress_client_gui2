import { useMemo, useState } from "react";
import { ChevronRight, ListPlus, Plus } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { TextTemplateTag } from "../api";
import { fieldScope, type TextSourceTable } from "../lib/invoiceHydration";
import { fieldChoices, listName, sourcesAt, type FieldSources } from "./fields";

type Props = FieldSources & {
  tags: TextTemplateTag[];
  scope: string;
  disabled?: boolean;
  onInsert(path: string, list?: string): void;
};

export function FieldPicker(props: Props) {
  const { tables, scope, tags, disabled, onInsert } = props;
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(100);
  const [list, setList] = useState<TextSourceTable>();
  const [prefix, setPrefix] = useState<string>();
  const { start, lists } = useMemo(() => sourcesAt(props, tags, scope),
    [tables, props.profile, props.attachment, props.rootTable, tags, scope]);
  const columns = useMemo(() => {
    const choices = fieldChoices(tables, list ? [list] : start, prefix);
    if (!prefix && !list && !props.rootTable && !props.attachment) {
      const known = new Set(choices.map(choice => choice.path));
      for (const tag of tags) {
        if (tag.kind !== "field" || tag.link || known.has(tag.relative) || fieldScope(tag.path) !== scope) continue;
        choices.push({ name: tag.relative, path: tag.relative, target: "" });
        known.add(tag.relative);
      }
    }
    return choices;
  }, [tables, start, list, prefix, tags, scope, props.rootTable, props.attachment]);
  const matches = (label: string) => label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const fields = columns.filter(column => matches(column.path) || matches(column.target));
  const repeats = list || prefix ? [] : lists.filter(table => matches(table.name));
  const title = list ? tr("text-workspace-repeat", { table: list.name }) : tr("text-workspace-insert");
  return (
    <aside className="flex h-full min-h-0 min-w-0 flex-col gap-2 p-2 text-sm" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="break-all font-medium">{title}</h4>
        {(list || prefix) && <Button type="button" size="xs" variant="ghost" onClick={() => {
          if (prefix) setPrefix(undefined);
          else setList(undefined);
          setQuery("");
        }}>{tr("common-back")}</Button>}
      </div>
      {(prefix || scope) && <div className="break-all font-mono text-xs text-muted-foreground">{prefix || scope}</div>}
      <Input type="search" className="h-8 shrink-0" aria-label={tr("text-workspace-search")} placeholder={tr("text-workspace-search")}
        value={query} onChange={event => { setQuery(event.target.value); setLimit(100); }} />
      <div className="min-h-0 overflow-y-auto">
        {repeats.length > 0 && <div className="mb-2">
          <h5 className="mb-1 text-xs text-muted-foreground">{tr("text-template-kind-lists")}</h5>
          {repeats.map(table => (
            <Button type="button" variant="ghost" size="sm" key={table.name} disabled={disabled}
              className="h-auto min-h-8 w-full justify-start gap-1 px-1 text-left whitespace-normal" onClick={() => {
                setList(table);
                setQuery("");
              }}>
              <ListPlus /><span className="break-all">{table.name}</span><ChevronRight className="ml-auto" />
            </Button>
          ))}
        </div>}
        {fields.length > 0 && <h5 className="mb-1 text-xs text-muted-foreground">{tr("text-template-kind-fields")}</h5>}
        {fields.slice(0, limit).map(column => (
          <Button type="button" variant="ghost" size="sm" key={column.path} disabled={disabled} title={column.path}
            className="h-auto min-h-8 w-full justify-between px-1 py-1 text-left whitespace-normal" onClick={() => {
              if (column.target) {
                setPrefix(column.path);
                setQuery("");
                return;
              }
              onInsert(column.path, list && listName(tags, scope, list.name));
              setList(undefined);
              setPrefix(undefined);
            }}>
            <span className="min-w-0 break-all">
              {column.name}
              <span className="block text-xs font-normal text-muted-foreground">{column.target || column.path}</span>
            </span>
            {column.target ? <ChevronRight /> : <Plus />}
          </Button>
        ))}
        {fields.length > limit && <Button variant="link" type="button" size="sm" onClick={() => setLimit(limit + 100)}>{tr("text-workspace-more")}</Button>}
        {!fields.length && !repeats.length && <div className="text-xs text-muted-foreground">{tr("gui-no-results")}</div>}
      </div>
    </aside>
  );
}
