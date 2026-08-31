import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { accountSuggestionsFromResponse, type AccountSuggestion } from "@/lib/forms/accountSuggestions";
import { nextPickerIndex } from "@/lib/forms/pickerNavigation";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";

export function AccountPathInput({
  profile,
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  profile: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState<AccountSuggestion[]>([]);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const requestSequence = useRef(0);

  useEffect(() => {
    if (!focused || dismissed || !profile) return;
    const requestId = ++requestSequence.current;
    setBusy(true);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.searchTable(profile, "ledger_accounts", value.trim(), 50);
        if (requestId !== requestSequence.current) return;
        setSuggestions(accountSuggestionsFromResponse(response));
        setHighlighted(null);
      } catch (cause) {
        if (requestId !== requestSequence.current) return;
        setSuggestions([]);
        setHighlighted(null);
        setError(translateError(cause));
      } finally {
        if (requestId === requestSequence.current) setBusy(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [dismissed, focused, profile, value]);

  function choose(suggestion: AccountSuggestion) {
    onChange(suggestion.path);
    setDismissed(true);
    setHighlighted(null);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setDismissed(true);
      setHighlighted(null);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (suggestions.length === 0) return;
      event.preventDefault();
      setDismissed(false);
      setHighlighted((current) => nextPickerIndex(current, suggestions.length, event.key === "ArrowDown" ? 1 : -1));
      return;
    }
    if (event.key === "Enter" && highlighted !== null) {
      event.preventDefault();
      choose(suggestions[highlighted]);
    }
  }

  const open = focused && !dismissed;
  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <Input
          value={value}
          onChange={(event) => {
            setDismissed(false);
            onChange(event.target.value);
          }}
          onFocus={() => {
            setFocused(true);
            setDismissed(false);
          }}
          onBlur={() => window.setTimeout(() => setFocused(false), 0)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="h-8 min-w-0 flex-1 text-sm"
          autoFocus={autoFocus}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="account-path-suggestions"
          aria-activedescendant={highlighted === null ? undefined : `account-path-suggestion-${highlighted}`}
        />
      </PopoverAnchor>
      <PopoverContent
        id="account-path-suggestions"
        role="listbox"
        align="start"
        sideOffset={4}
        className="w-[var(--radix-popover-trigger-width)] min-w-80 p-1"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="max-h-64 overflow-y-auto">
          {suggestions.map((suggestion, index) => (
            <button
              key={`${suggestion.id}:${suggestion.path}`}
              id={`account-path-suggestion-${index}`}
              type="button"
              role="option"
              aria-selected={highlighted === index}
              data-state={highlighted === index ? "selected" : undefined}
              className="flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent data-[state=selected]:bg-accent"
              onMouseEnter={() => setHighlighted(index)}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(suggestion);
              }}
            >
              <span className="min-w-0 flex-1 truncate font-medium">{suggestion.path}</span>
              {suggestion.currency && <span className="shrink-0 text-xs text-muted-foreground">{suggestion.currency}</span>}
            </button>
          ))}
          {suggestions.length === 0 && (
            <div className={`px-3 py-4 text-center text-xs ${error ? "text-destructive" : "text-muted-foreground"}`}>
              {busy ? tr("msg-searching") : error || tr("msg-no-results-2")}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
