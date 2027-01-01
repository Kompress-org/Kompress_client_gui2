import { useMemo, useState } from "react";
import { useLiveDataMenu } from "@/records/useLiveDataMenu";
import { useRecordFeed } from "@/records/useRecordSync";
import { ArrowDown, ArrowUp, ChevronUp, Pin, RotateCcw, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { FieldGuideMenu } from "@/records/fieldGuide/FieldGuideMenu";
import { fieldGuides } from "@/records/fieldGuide/guide";
import { dataMenuItems, type DataMenuItem, type DataMenuLayout } from "@/records/lib/dataMenu";
import type { TargetTableFormatter } from "@/records/lib/linkedRowInfo";
import type { FieldView } from "@/records/lib/recordEditorHelpers";
import { fieldKey } from "@/records/lib/recordViewPreference";
import type { FormStateShape } from "@/records/lib/state";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

type RecordDataMenuProps = {
  liveProfile?: string;
  tabActive: boolean;
  form: FormStateShape;
  /** The index of the field the cursor is on. */
  active: number;
  fieldViews: FieldView[];
  formatter: TargetTableFormatter;
  dataMenu: DataMenuLayout;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectField: (key: string) => void;
};

function valueOf(item: DataMenuItem) {
  switch (item.status) {
    case "restricted": return tr("data-menu-status-restricted");
    case "deleted": return tr("data-menu-status-deleted");
    case "unavailable": return tr("data-menu-status-unavailable");
    default: return item.value || "—";
  }
}

function sourceOf({ source, field }: DataMenuItem) {
  return field.linkColumn ? `${source} · ${field.linkColumn}` : source;
}

export function RecordDataMenu({ liveProfile, tabActive, form, active, fieldViews, formatter, dataMenu, open, onOpenChange, onSelectField }: RecordDataMenuProps) {
  const current = useLiveDataMenu(form, dataMenu.pins, open, liveProfile);
  const disconnected = useRecordFeed(s => s.disconnected);
  const { pins, sources } = dataMenuItems(current, fieldViews, formatter, dataMenu, open);
  const guides = useMemo(() => fieldGuides(form.fields), [form.fields]);
  if (!pins.length && !open && !guides.length) return null;
  return (
    <div className="flex min-w-0 shrink-0 items-center justify-end gap-4 px-4 py-2">
      {(pins.length > 0 || open) && liveProfile && disconnected && (
        <span role="status" className="text-xs text-warning-text">{tr("data-menu-sync-paused")}</span>
      )}
      <div className="record-text flex min-w-0 flex-wrap justify-end gap-y-1 overflow-y-auto max-h-[20vh] divide-x" aria-live="polite">
        {pins.map((item) => {
          const value = valueOf(item);
          const target = item.field.linkColumn ?? item.field.column;
          const label = pins.some((pin) => pin !== item && pin.label === item.label) && item.field.linkColumn
            ? `${item.field.linkColumn} · ${item.label}`
            : item.label;
          return (
            <button type="button" key={fieldKey(item.field)}
              className="group flex min-w-0 max-w-64 cursor-pointer flex-col items-start px-4 text-left last:pr-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              title={`${sourceOf(item)} · ${item.field.column}\n${value}\n${tr("data-menu-jump-to-link", { column: target })}`}
              onClick={() => onSelectField(target)}>
              <span className="max-w-full truncate text-xs text-muted-foreground group-hover:underline">{label}</span>
              <span className={`max-w-full truncate text-sm font-semibold tabular-nums ${item.changed || item.status ? "text-warning-text" : ""}`}>{value}</span>
            </button>
          );
        })}
      </div>
      {guides.length > 0 && <FieldGuideMenu guides={guides} activeKey={form.fields[active]?.dataKey} tabActive={tabActive} />}
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <Button type="button" size="sm" variant="outline">
            <Pin className="size-3.5" />{tr("data-menu-title")}<ChevronUp className="size-3.5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent side="top" align="end" aria-label={tr("data-menu-title")}
          className="flex max-h-[min(34rem,var(--radix-popover-content-available-height))] w-[min(25rem,calc(100vw-2rem))] flex-col gap-3 p-3">
          <DataMenuPicker pins={pins} sources={sources} menu={dataMenu} close={() => onOpenChange(false)} />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function DataMenuPicker({ pins, sources, menu, close }: ReturnType<typeof dataMenuItems> & {
  menu: DataMenuLayout;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLocaleLowerCase();
  const matches = (item: DataMenuItem) =>
    [item.label, item.field.column, sourceOf(item)].some((text) => text.toLocaleLowerCase().includes(needle));
  const groups = [
    { title: tr("data-menu-pinned"), fields: pins, pinned: true },
    ...sources.map((source) => ({
      title: tr("data-menu-from", { table: sourceOf(source.fields[0]) }), fields: source.fields, pinned: false,
    })),
  ].map((group) => ({ ...group, fields: group.fields.filter(matches) })).filter((group) => group.fields.length);

  return (
    <>
      <div className="flex items-center gap-2">
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          aria-label={tr("data-menu-search")} placeholder={tr("data-menu-search")} />
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tr("import-progress-done-close")} onClick={close}><X /></Button>
      </div>
      <div className="record-text min-h-0 space-y-3 overflow-y-auto overscroll-contain">
        {!groups.length && <p className="p-2 text-sm text-muted-foreground">{tr("msg-no-results")}</p>}
        {groups.map(({ title, fields, pinned }) => (
          <section key={title} aria-label={title}>
            <h3 className="mb-1 truncate px-1 text-xs font-medium text-muted-foreground" title={title}>{title}</h3>
            {fields.map((item, index) => {
              const { field, label } = item;
              const value = valueOf(item);
              return (
                <div key={fieldKey(field)} className="flex items-center gap-1 rounded px-1 hover:bg-muted">
                  <label className="flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={pinned} onChange={() => menu.toggle(field)}
                      className="size-4 shrink-0 accent-primary" aria-label={`${sourceOf(item)} · ${label}`} />
                    <span className="min-w-0 flex-1 truncate" title={`${sourceOf(item)} · ${field.column}`}>
                      {label}
                      {(pinned || menu.isDefault(field)) && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {[pinned && sourceOf(item), menu.isDefault(field) && tr("data-menu-default")].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                    <span className="max-w-[42%] truncate tabular-nums" title={value}>{value}</span>
                  </label>
                  {pinned && !needle && ([-1, 1] as const).map((direction) => {
                    const adjacent = fields[index + direction];
                    const text = tr(direction === -1 ? "builder-move-up" : "builder-move-down", { name: label });
                    return (
                      <Button key={direction} type="button" variant="ghost" size="icon-xs"
                        aria-label={text} title={text} disabled={!adjacent} onClick={() => menu.swap(field, adjacent.field)}>
                        {direction === -1 ? <ArrowUp /> : <ArrowDown />}
                      </Button>
                    );
                  })}
                </div>
              );
            })}
          </section>
        ))}
      </div>
      <Button type="button" variant="ghost" size="sm" className="self-start" disabled={!menu.customized} onClick={menu.reset}>
        <RotateCcw />{tr("data-menu-reset")}
      </Button>
    </>
  );
}
