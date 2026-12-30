import { listAction } from "@/shared/keybindings/keybindings";
import { Command, CommandItem, CommandList } from "@/shared/ui/command";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { recordsApi, type SearchField } from "@/records/api";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { useWorkspace } from "@/workspace/store";
import { translate as tr, translateError } from "@/i18n";
import { linkSelectedValue, linkSuggestionsFromResponse, type LinkSuggestion } from "@/records/lib/linkSuggestions";
import { keepInputFocusOnTouch, linkPickerIndex, nextPickerIndex } from "@/records/lib/pickerNavigation";
import { PickerInput } from "@/records/components/PickerInput";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/ui/popover";
import { useIsMobile } from "@/shared/utils/use-mobile";
import { Search } from "lucide-react";

export function RecordLinkInput({
  profile,
  targetTable,
  displayColumns,
  scope,
  selected,
  selectedDisplay,
  onClearSelection,
  onSelect,
  onQueryChange,
  placeholder,
  autoFocus,
  problem,
  isPhone,
  wrapText,
  onOpenPicker,
}: {
  profile: string;
  targetTable: string;
  displayColumns: string[];
  /** Conditions every offered row meets; the list names them. */
  scope?: SearchField[];
  selected: boolean;
  selectedDisplay: string;
  onClearSelection: () => void;
  onSelect: (id: string, displayValues: string[]) => void;
  onQueryChange?: (text: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  problem?: ReactNode;
  /** Phones list each suggestion as two stacked lines instead of side-by-side columns; without it the viewport width decides. */
  isPhone?: boolean;
  wrapText?: boolean;
  /** Opens the Space P choose panel with the typed text; without it the field opens the panel itself. */
  onOpenPicker?: (query: string) => void;
}) {
  const searchProfile = useWorkspace((state) => recordSearchProfile(profile, state.selectedProfile));
  const recordFormatting = useRecordFormatting(searchProfile);
  const compactViewport = useIsMobile();
  const stacked = isPhone ?? compactViewport;
  const [listId, setListId] = useState<string>();
  const [query, setQuery] = useState(selectedDisplay);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [columns, setColumns] = useState<string[]>(displayColumns);
  const [suggestions, setSuggestions] = useState<LinkSuggestion[]>([]);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [pickerQuery, setPickerQuery] = useState<string | null>(null);
  // Callers work the scope out on every render; the list starts again only when it changes.
  const scopeKey = JSON.stringify(scope ?? []);
  const requestSequence = useRef(0);
  // Runs the search still waiting for a typing pause.
  const searchNow = useRef<() => void>(undefined);
  const typed = useRef(false);
  // Focus coming back from the choose panel must not reopen the list it was opened from.
  const returningFromPicker = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [activeOptionId, setActiveOptionId] = useState<string>();
  useEffect(() => {
    setListId(menuRef.current?.querySelector<HTMLElement>("[cmdk-list]")?.id);
    setActiveOptionId(highlighted === null ? undefined : menuRef.current?.querySelector<HTMLElement>(`[cmdk-item][data-value="${highlighted}"]`)?.id);
  }, [highlighted, suggestions, focused, dismissed]);

  // Shows the chosen value unless the user is typing, also when the panel chose it while the field kept focus.
  useEffect(() => {
    if (!focused || !typed.current) setQuery(selectedDisplay);
  }, [focused, selectedDisplay]);

  // Another table's rows, or rows outside the scope, never belong in the list, not even greyed.
  useLayoutEffect(() => setSuggestions([]), [searchProfile, targetTable, scopeKey]);

  // The previous rows stay, greyed and not choosable, until the new ones arrive.
  useLayoutEffect(() => {
    if (!focused || dismissed || !searchProfile || !targetTable) return;
    const requestId = ++requestSequence.current;
    setHighlighted(null);
    setBusy(true);
    setError("");
    const search = async () => {
      window.clearTimeout(timer);
      searchNow.current = undefined;
      try {
        // The same full-text search as Space P, so a row is found by what its links point at, not only its own values.
        const response = await recordsApi.search(searchProfile, targetTable, query.trim(), JSON.parse(scopeKey), 60, 0);
        if (requestId !== requestSequence.current) return;
        const normalized = linkSuggestionsFromResponse(response, displayColumns, query);
        setColumns(normalized.columns);
        setSuggestions(normalized.suggestions);
        setHighlighted(typed.current && normalized.suggestions.length > 0 ? 0 : null);
      } catch (cause) {
        if (requestId !== requestSequence.current) return;
        setColumns(displayColumns);
        setSuggestions([]);
        setHighlighted(null);
        setError(translateError(cause));
      } finally {
        if (requestId === requestSequence.current) setBusy(false);
      }
    };
    const timer = window.setTimeout(search, 180);
    searchNow.current = search;
    return () => {
      requestSequence.current += 1;
      searchNow.current = undefined;
      window.clearTimeout(timer);
    };
  }, [dismissed, displayColumns, focused, searchProfile, query, scopeKey, targetTable]);

  function choose(suggestion: LinkSuggestion) {
    if (busy) return;
    typed.current = false;
    setQuery(selectedText(suggestion));
    setDismissed(true);
    setHighlighted(null);
    onSelect(suggestion.id, suggestion.values);
  }

  // The last row of the list hands the typed text to the Space P choose panel, which shows every column of a row.
  function openPicker() {
    const typedQuery = typed.current ? query.trim() : "";
    typed.current = false;
    returningFromPicker.current = true;
    setDismissed(true);
    setHighlighted(null);
    if (onOpenPicker) onOpenPicker(typedQuery);
    else setPickerQuery(typedQuery);
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    const action = listAction(event, "picker");
    if (action === "exit") {
      typed.current = false;
      setDismissed(true);
      setHighlighted(null);
      return;
    }
    // Enter skips the typing pause, and holding it must not choose a row that has only just appeared.
    if (open && action === "select" && (busy || event.repeat)) {
      event.preventDefault();
      event.stopPropagation();
      searchNow.current?.();
      return;
    }
    if (action === "move_next" || action === "move_previous") {
      event.preventDefault();
      setDismissed(false);
      setHighlighted(nextPickerIndex(current, suggestions.length + 1, action === "move_next" ? 1 : -1));
      return;
    }
    // Tab on the value the field already holds, or on the row opening the panel, just moves on.
    if (action === "command_autocomplete" && current !== null && (current === keptIndex || current === pickerIndex)) {
      setDismissed(true);
      return;
    }
    if ((action === "select" || action === "command_autocomplete") && current !== null) {
      event.preventDefault();
      if (current === pickerIndex) openPicker();
      else if (suggestions[current]) choose(suggestions[current]);
    }
  }

  const open = focused && !dismissed;
  // Like the TUI's lists, an open list always has a row selected, so Enter and Tab take the row that is shown selected.
  // Until something is typed, that row is the value the field already holds.
  const keptIndex = selected && !typed.current ? suggestions.findIndex((suggestion) => selectedText(suggestion) === selectedDisplay) : -1;
  // With nothing found for typed text, Enter opens the panel instead of leaving the field.
  const pickerIndex = suggestions.length;
  const current = open ? linkPickerIndex(busy, highlighted, pickerIndex, keptIndex, typed.current) : null;
  return (
    <>
    <Popover open={open} onOpenChange={(nextOpen) => { if (!nextOpen) setFocused(false); }}>
      <PopoverAnchor asChild>
        <PickerInput
          wrapText={wrapText}
          value={query}
          onValueChange={(text) => {
            if (selected) onClearSelection();
            typed.current = true;
            returningFromPicker.current = false;
            setHighlighted(null);
            setQuery(text);
            onQueryChange?.(text);
            setDismissed(false);
          }}
          onFocus={(event) => {
            if (returningFromPicker.current) {
              returningFromPicker.current = false;
              setFocused(true);
              return;
            }
            typed.current = false;
            setFocused(true);
            setDismissed(false);
            if (selectedDisplay) event.currentTarget.select();
          }}
          onBlur={() => window.setTimeout(() => { if (!menuRef.current?.contains(document.activeElement)) setFocused(false); }, 0)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          enterKeyHint="search"
          autoComplete="off"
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
        className="w-auto min-w-[var(--radix-popover-trigger-width)] max-w-[min(48rem,calc(100vw-2rem))] overflow-hidden p-0 max-md:min-w-[min(var(--radix-popover-trigger-width),calc(100vw-1rem))] max-md:max-w-[calc(100vw-1rem)]"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {problem}
        {!!scope?.length && (
          <div className="truncate border-b px-3 py-1.5 text-xs text-muted-foreground">
            {scope.map((field) => `${field.kind === "child" ? field.table : field.column}: ${field.display ?? field.value}`).join(" · ")}
          </div>
        )}
        <Command ref={menuRef} shouldFilter={false} value={current === null ? "none" : String(current)}>
          {/* The scroll padding keeps the highlighted row clear of the sticky column names. */}
          <CommandList className={`max-h-72 overflow-auto max-md:max-h-[min(18rem,40dvh)] max-md:overscroll-contain ${stacked ? "" : "scroll-pt-9"}`}>
          {!stacked && columns.length > 0 && suggestions.length > 0 && (
            <div
              className="sticky top-0 grid border-b bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(9rem, 1fr))` }}
            >
              {columns.map((column) => (
                <div key={column} className="px-3 py-2">{column}</div>
              ))}
            </div>
          )}
          {stacked && suggestions.map((suggestion, index) => {
            const values = (suggestion.values.length > 0 ? suggestion.values : [suggestion.display])
              .map((value, valueIndex) => recordFormatting.field(targetTable, columns[valueIndex], value))
              .filter((value) => value.trim());
            return (
              <CommandItem
                key={suggestion.id}
                value={String(index)}
                disabled={busy}
                onSelect={() => { const selection = window.getSelection(); if (selection && !selection.isCollapsed && menuRef.current?.contains(selection.anchorNode)) return; choose(suggestion); }}
                className="flex min-h-11 w-full flex-col items-stretch gap-0.5 px-3 py-2 text-left"
                onPointerDown={keepInputFocusOnTouch}
                onPointerMove={() => setHighlighted(index)}
                tabIndex={-1}
              >
                <span className="truncate font-medium">{values[0] || "—"}</span>
                {values.length > 1 && <span className="truncate text-xs text-muted-foreground">{values.slice(1).join(" · ")}</span>}
              </CommandItem>
            );
          })}
          {!stacked && suggestions.map((suggestion, index) => (
            <CommandItem
              key={suggestion.id}
              value={String(index)}
              disabled={busy}
              onSelect={() => { const selection = window.getSelection(); if (selection && !selection.isCollapsed && menuRef.current?.contains(selection.anchorNode)) return; choose(suggestion); }}
              className="grid w-full"
              style={{ gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(9rem, 1fr))` }}
              onPointerDown={keepInputFocusOnTouch}
              onPointerMove={() => setHighlighted(index)}
              tabIndex={-1}
            >
              {(suggestion.values.length > 0 ? suggestion.values : [suggestion.display]).map((value, valueIndex) => (
                <span
                  key={`${columns[valueIndex] ?? valueIndex}`}
                  className="truncate px-3 py-2.5"
                  title={recordFormatting.field(targetTable, columns[valueIndex], value)}
                >
                  {recordFormatting.field(targetTable, columns[valueIndex], value) || "—"}
                </span>
              ))}
            </CommandItem>
          ))}
          {suggestions.length === 0 && (
            <div className={`px-3 py-5 text-center text-xs ${error ? "text-destructive-text" : "text-muted-foreground"}`}>
              {busy ? tr("msg-searching") : error || tr("msg-no-results-2")}
            </div>
          )}
          <CommandItem
            value={String(pickerIndex)}
            onSelect={openPicker}
            className="flex min-h-9 w-full items-center gap-2 border-t px-3 py-2 text-primary max-md:min-h-11"
            onPointerDown={keepInputFocusOnTouch}
            onPointerMove={() => setHighlighted(pickerIndex)}
            tabIndex={-1}
          >
            <Search className="size-4 shrink-0" />
            {/* Phones show no preview pane, so the row does not promise one there. */}
            <span className="truncate">{tr(stacked ? "record-link-search-in-picker-phone" : "record-link-search-in-picker")}</span>
          </CommandItem>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
    {!onOpenPicker && (
      <RecordPickDialog
        open={pickerQuery !== null}
        onOpenChange={(nextOpen) => { if (!nextOpen) setPickerQuery(null); }}
        profile={profile}
        fieldName={placeholder ?? targetTable}
        targetTable={targetTable}
        scope={scope}
        initialQuery={pickerQuery ?? ""}
        isPhone={isPhone}
        onChoose={(id, values) => {
          setQuery(linkSelectedValue(values) || id);
          onSelect(id, values);
        }}
      />
    )}
    </>
  );
}

function selectedText(suggestion: LinkSuggestion): string {
  return linkSelectedValue(suggestion.values) || suggestion.id;
}
