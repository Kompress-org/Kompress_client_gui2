import { translate as tr } from "@/i18n";
import { Badge } from "@/shared/ui/badge";
import type { Channel } from "./api";
import { environmentLabels, ProviderEnvironment } from "./postman/model";

export type HistoryFilter = { filter: string; onFilter: (name: string) => void };

export function PostmanName({ name, channel, environment = channel?.account?.environment ?? ProviderEnvironment.Unspecified }: {
  name: string; channel?: Channel; environment?: ProviderEnvironment;
}) {
  return <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
    <bdi className="min-w-0 font-semibold [overflow-wrap:anywhere]">{name}</bdi>
    <Badge variant="outline" className={environment === ProviderEnvironment.Production ? "bg-background" : "bg-background text-warning-text"}>
      {tr(environmentLabels[environment])}
    </Badge>
  </span>;
}

export function ChannelPicker({ channels, filter, disabled, onFilter }: HistoryFilter & {
  channels: Channel[]; disabled?: boolean;
}) {
  if (channels.length < 2) return null;
  return <label className="grid min-w-0 max-w-full gap-1 text-sm">{tr("postman-filter-history")}
    <select className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2"
      value={filter} disabled={disabled} onChange={event => onFilter(event.target.value)}>
      <option value="">{tr("postman-all")}</option>
      {channels.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
    </select>
  </label>;
}
