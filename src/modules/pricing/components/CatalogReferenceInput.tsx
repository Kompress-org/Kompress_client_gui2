import { useState, type KeyboardEvent } from "react";
import { translate as tr } from "@/i18n";
import type { CatalogChoice } from "@/modules/pricing/lib/catalogReferences";
import { Button } from "@/shared/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/shared/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { listAction } from "@/shared/keybindings/keybindings";

const coarsePointer = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

export function CatalogReferenceInput({ value, choices, onChange, label, loading, error, onRefresh, onPopupKeyDown, disabled = false, defaultOpen = false }: {
  value: string; choices: CatalogChoice[]; onChange: (value: string) => void; label: string;
  loading: boolean; error: string; onRefresh: () => void; onPopupKeyDown: (event: KeyboardEvent) => void; disabled?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const selected = choices.find((choice) => choice.value === value);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button type="button" variant="outline" className="w-full justify-start truncate max-md:min-h-11 [@media(pointer:coarse)]:min-h-11" disabled={disabled}
      autoFocus aria-label={label} role="combobox" aria-expanded={open}>
      {selected?.label ?? (value ? tr("pricing-selection-unavailable") : tr("gui-pick"))}
    </Button></PopoverTrigger>
    <PopoverContent className="w-[min(36rem,calc(100vw-2rem))] p-0 max-md:w-[calc(100vw-1rem)]" align="start" onKeyDown={onPopupKeyDown}
      // A touch keyboard would cover the choices, so touch screens open on the list and focus the search on tap.
      onOpenAutoFocus={coarsePointer() || defaultOpen ? (event) => { event.preventDefault(); (event.currentTarget as HTMLElement | null)?.focus(); } : undefined}>
      {/* The list opens on the current choice; Tab accepts it like the other field choices. */}
      <Command defaultValue={selected ? value : undefined}>
        <CommandInput listMode="picker" placeholder={label} enterKeyHint="search" autoComplete="off" onKeyDown={(event) => {
          if (listAction(event, "picker") !== "command_autocomplete") return;
          event.preventDefault();
          event.currentTarget.dispatchEvent(new globalThis.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        }} />
        <CommandList>
          <CommandEmpty>{loading ? tr("msg-loading") : error || tr("pricing-no-matching-reference")}</CommandEmpty>
          <CommandItem value="__clear" onSelect={() => { onChange(""); setOpen(false); }}>{tr("grants-clear")}</CommandItem>
          {choices.map((choice) => <CommandItem key={choice.value} value={choice.value} keywords={[choice.label]}
            onSelect={() => { onChange(choice.value); setOpen(false); }}>{choice.label}</CommandItem>)}
        </CommandList>
      </Command>
      {error && <p role="alert" className="px-3 py-2 text-sm text-destructive-text">{error}</p>}
      <Button type="button" variant="ghost" className="[@media(pointer:coarse)]:min-h-11 max-md:w-full" disabled={loading} onClick={onRefresh}>{tr("msg-refresh")}</Button>
    </PopoverContent>
  </Popover>;
}
