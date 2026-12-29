import { useEffect, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Toolbar, ToolbarField } from "@/shared/layout/Toolbar";
import { DatePicker } from "@/shared/ui/date-picker";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import type { Channel } from "../api";
import { ChannelPicker, type HistoryFilter } from "../ChannelPicker";
import { appliedFilter, useInbox, type InboxFilter } from "./inbox";

const TYPING_PAUSE = 300;

/** Search and days of receipt. The postman is offered only when there is a choice. */
export function FilterBar({ channels, children, ...history }: HistoryFilter & { channels: Channel[]; children: ReactNode }) {
  const filter = useInbox(state => state.filter);
  const [text, setText] = useState(filter.text);
  const { from, to } = appliedFilter(filter);
  const change = (part: Partial<InboxFilter>) => useInbox.setState(({ filter }) => ({ filter: { ...filter, ...part } }));
  // The filter was cleared elsewhere.
  useEffect(() => setText(filter.text), [filter.text]);
  useEffect(() => {
    if (text === filter.text) return;
    const timer = setTimeout(() => change({ text }), TYPING_PAUSE);
    return () => clearTimeout(timer);
  }, [text]);
  return <Toolbar>
    <ToolbarField grow className="min-w-[min(100%,14rem)] flex-[1_1_14rem]">
      <Label htmlFor="received-search">{tr("received-search")}</Label>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input id="received-search" type="search" className="pl-9" value={text} placeholder={tr("received-search-hint")}
          onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === "Enter") change({ text }); }} />
      </div>
    </ToolbarField>
    {([["from", "received-from"], ["to", "received-to"]] as const).map(([side, label]) => <ToolbarField key={side} className="w-44 min-w-40 max-sm:w-auto max-sm:flex-1">
      <Label htmlFor={label}>{tr(label)}</Label>
      <DatePicker id={label} label={tr(label)} value={filter[side]} onValueChange={value => change({ [side]: value })}
        min={side === "to" && from || undefined} max={side === "from" && to || undefined} />
    </ToolbarField>)}
    <ChannelPicker channels={channels} {...history} />
    {children}
  </Toolbar>;
}
