import { useState } from "react";
import { translate as tr } from "@/i18n";
import type { CatalogChoice } from "@/lib/forms/catalogReferences";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function CatalogReferenceInput({ value, choices, onChange, label, loading, error, onRefresh, disabled = false }: {
  value: string; choices: CatalogChoice[]; onChange: (value: string) => void; label: string;
  loading: boolean; error: string; onRefresh: () => void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = choices.find((choice) => choice.value === value);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button type="button" variant="outline" className="w-full justify-start truncate" disabled={disabled}
      aria-label={label} role="combobox" aria-expanded={open}>
      {selected?.label ?? (value ? tr("pricing-selection-unavailable") : tr("gui-pick"))}
    </Button></PopoverTrigger>
    <PopoverContent className="w-[min(36rem,calc(100vw-2rem))] p-0" align="start" onKeyDown={(event) => event.stopPropagation()}>
      <Command>
        <CommandInput listMode="picker" placeholder={label} />
        <CommandList>
          <CommandEmpty>{loading ? tr("msg-loading") : error || tr("pricing-no-matching-reference")}</CommandEmpty>
          <CommandItem value="__clear" onSelect={() => { onChange(""); setOpen(false); }}>{tr("grants-clear")}</CommandItem>
          {choices.map((choice) => <CommandItem key={choice.value} value={choice.value} keywords={[choice.label]}
            onSelect={() => { onChange(choice.value); setOpen(false); }}>{choice.label}</CommandItem>)}
        </CommandList>
      </Command>
      {error && <p role="alert" className="px-3 py-2 text-sm text-destructive">{error}</p>}
      <Button type="button" variant="ghost" disabled={loading} onClick={onRefresh}>{tr("msg-refresh")}</Button>
    </PopoverContent>
  </Popover>;
}
