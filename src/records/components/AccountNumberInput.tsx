import { listAction } from "@/shared/keybindings/keybindings";
import { Command, CommandItem, CommandList } from "@/shared/ui/command";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { recordsApi } from "@/records/api";
import { translate as tr, translateError } from "@/i18n";
import {
  accountNumberDraftCanonical,
  editAccountNumberDraft,
  formatAccountNumberDisplay,
} from "@/records/lib/accountNumberInput";
import { accountSuggestionsFromResponse, type AccountSuggestion } from "@/records/lib/accountSuggestions";
import { keepInputFocusOnTouch, nextPickerIndex } from "@/records/lib/pickerNavigation";
import { PickerInput } from "@/records/components/PickerInput";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/ui/popover";

export function AccountNumberInput({
  profile,
  value,
  onChange,
  placeholder,
  autoFocus,
  problem,
  id,
  wrapText,
}: {
  profile: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  problem?: ReactNode;
  id?: string;
  wrapText?: boolean;
}) {
  const [listId, setListId] = useState<string>();
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState<AccountSuggestion[]>([]);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const requestSequence = useRef(0);
  const normalizationSequence = useRef(0);
  const typed = useRef(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const setInput = useCallback((element: HTMLInputElement | HTMLTextAreaElement | null) => { inputRef.current = element; }, []);
  const menuRef = useRef<HTMLDivElement>(null);
  const [activeOptionId, setActiveOptionId] = useState<string>();
  const [draft, setDraft] = useState<string | null>(null);
  const [caretRequest, setCaretRequest] = useState<{ pos: number; seq: number } | null>(null);
  const effectiveDraft = draft !== null && accountNumberDraftCanonical(draft) === value ? draft : null;
  const displayValue = effectiveDraft ?? formatAccountNumberDisplay(value);

  useEffect(() => {
    if (draft !== null && accountNumberDraftCanonical(draft) !== value) {
      setDraft(null);
    }
  }, [draft, value]);

  useLayoutEffect(() => {
    if (!caretRequest || !inputRef.current) return;
    if (document.activeElement === inputRef.current) {
      inputRef.current.setSelectionRange(caretRequest.pos, caretRequest.pos);
    }
  }, [caretRequest]);

  useEffect(() => {
    setListId(menuRef.current?.querySelector<HTMLElement>("[cmdk-list]")?.id);
    setActiveOptionId(highlighted === null ? undefined : menuRef.current?.querySelector<HTMLElement>(`[cmdk-item][data-value="${highlighted}"]`)?.id);
  }, [highlighted, suggestions, focused, dismissed]);

  useEffect(() => {
    if (!focused || dismissed || !profile) return;
    const requestId = ++requestSequence.current;
    setBusy(true);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const response = await recordsApi.searchTable(profile, "ledger_accounts", value.trim(), 50);
        if (requestId !== requestSequence.current) return;
        const found = accountSuggestionsFromResponse(response);
        setSuggestions(found);
        setHighlighted(typed.current && found.length > 0 ? 0 : null);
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
    ++normalizationSequence.current;
    typed.current = false;
    setDraft(null);
    setError("");
    onChange(suggestion.number);
    setDismissed(true);
    setHighlighted(null);
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    const action = listAction(event, "picker");
    if (action === "exit") {
      typed.current = false;
      setDismissed(true);
      setHighlighted(null);
      return;
    }
    if (action === "move_next" || action === "move_previous") {
      if (suggestions.length === 0) return;
      event.preventDefault();
      setDismissed(false);
      setHighlighted(nextPickerIndex(current, suggestions.length, action === "move_next" ? 1 : -1));
      return;
    }
    // Tab on the account the field already holds just moves on.
    if (action === "command_autocomplete" && current !== null && current === keptIndex) {
      setDismissed(true);
      return;
    }
    if ((action === "select" || action === "command_autocomplete") && current !== null) {
      event.preventDefault();
      choose(suggestions[current]);
    }
  }

  const open = focused && !dismissed;
  // Like the TUI's lists, an open list always has a row selected, so Enter and Tab take the row that is shown selected.
  // Until something is typed, that row is the account the field already holds.
  const keptIndex = value && !typed.current ? suggestions.findIndex((suggestion) => suggestion.number === value) : -1;
  const current = open && suggestions.length > 0 ? highlighted ?? Math.max(keptIndex, 0) : null;
  return (
    <Popover open={open} onOpenChange={(nextOpen) => { if (!nextOpen) setFocused(false); }}>
      <PopoverAnchor asChild>
        <PickerInput
          ref={setInput}
          wrapText={wrapText}
          id={id}
          value={displayValue}
          onValueChange={(rawInput, selectionStart) => {
            typed.current = true;
            setHighlighted(null);
            setDismissed(false);
            const next = editAccountNumberDraft(displayValue, rawInput, selectionStart);
            setDraft(next.display);
            if (next.display !== rawInput && next.caret !== null) {
              setCaretRequest((previous) => ({ pos: next.caret!, seq: (previous?.seq ?? 0) + 1 }));
            }
            const nextValue = next.canonical ?? next.display;
            if (nextValue !== value) onChange(nextValue);
            const sequence = ++normalizationSequence.current;
            if (!next.display) { setError(""); return; }
            invoke<string>("normalize_account_number", { value: next.display }).then((number) => {
              if (sequence === normalizationSequence.current) {
                if (number !== nextValue) onChange(number);
                setError("");
              }
            }).catch((cause) => { if (sequence === normalizationSequence.current) setError(translateError(cause)); });
          }}
          onFocus={() => {
            typed.current = false;
            setFocused(true);
            setDismissed(false);
          }}
          onBlur={() => {
            setDraft(null);
            window.setTimeout(() => { if (!menuRef.current?.contains(document.activeElement)) setFocused(false); }, 0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          // Account numbers (`311`, `311/100`) and account names are typed as written: the keyboard must not rewrite them.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="search"
          aria-invalid={!!error}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeOptionId}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="w-[var(--radix-popover-trigger-width)] min-w-80 p-1 max-md:min-w-[min(20rem,calc(100vw-1rem))] max-md:max-w-[calc(100vw-1rem)]"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {problem}
        {error && <p className="px-3 py-2 text-xs text-destructive-text">{error}</p>}
        <Command ref={menuRef} shouldFilter={false} value={current === null ? "none" : String(current)}>
          <CommandList className="max-h-64 max-md:max-h-[min(16rem,40dvh)]">
          {suggestions.map((suggestion, index) => (
            <CommandItem
              key={`${suggestion.id}:${suggestion.number}`}
              value={String(index)}
              onSelect={() => { const selection = window.getSelection(); if (selection && !selection.isCollapsed && menuRef.current?.contains(selection.anchorNode)) return; choose(suggestion); }}
              className="gap-3 max-md:min-h-11"
              onPointerDown={keepInputFocusOnTouch}
              onPointerMove={() => setHighlighted(index)}
              tabIndex={-1}
            >
              <span className="min-w-0 flex-1 truncate font-medium">{suggestion.display}</span>
              {suggestion.currency && <span className="shrink-0 text-xs text-muted-foreground">{suggestion.currency}</span>}
            </CommandItem>
          ))}
          {suggestions.length === 0 && (
            <div className={`px-3 py-4 text-center text-xs ${error ? "text-destructive-text" : "text-muted-foreground"}`}>
              {busy ? tr("msg-searching") : error || tr("msg-no-results-2")}
            </div>
          )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
