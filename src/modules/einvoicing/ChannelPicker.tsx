import { translate as tr } from "@/i18n";
import type { Channel } from "./api";
import { canExchange } from "./postman/setup";

export function ChannelPicker({ channels, channel, disabled, onChange }: {
  channels: Channel[]; channel: string; disabled?: boolean; onChange: (name: string) => void;
}) {
  return <label className="grid min-w-0 max-w-full gap-1 text-sm">{tr("einvoicing-channel")}
    <select className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2"
      value={channel} disabled={disabled} onChange={event => onChange(event.target.value)}>
      {channels.map(item => <option key={item.name} value={item.name}>
        {item.name}{!canExchange(item) && " · " + tr("postman-disabled")}
      </option>)}
    </select>
  </label>;
}
