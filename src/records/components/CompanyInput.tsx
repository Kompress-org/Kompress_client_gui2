import { actionIn, listAction } from "@/shared/keybindings/keybindings";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { revealHighlighted } from "@/shared/ui/option_reveal/optionReveal";
import { WrappingInput } from "@/shared/ui/wrapping-input";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/ui/popover";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { CompanyOptions, CompanySearchFooter, highlightedCompanyId } from "@/records/companyPicker/CompanyOptions";
import { useCompanySearch } from "@/records/companyPicker/useCompanySearch";
import { COMPANY_DIRECTORY_MODULE, type CompanyDirectory, type CompanySelection } from "@/records/lib/companies";
import { translate as tr } from "@/i18n";

export function CompanyInput({ profile, active, picking = false, directory, value, query, selectedDisplay, onQuery, onSelect, onCreate }: {
  profile: string;
  active: boolean;
  /** The full picker is open over the field, which then drops its own search and verification. */
  picking?: boolean;
  directory: CompanyDirectory | undefined;
  /** The id of the linked company. */
  value: string;
  query: string | undefined;
  selectedDisplay: string;
  onQuery: (query: string) => void;
  onSelect: (selection: CompanySelection) => void;
  onCreate: () => void;
}) {
  const modules = useModuleConfiguration(moduleScope(profile));
  const module = COMPANY_DIRECTORY_MODULE;
  const unavailable = moduleUnavailable(modules, module);
  const blocked = !active || unavailable;
  const placeholder = tr("companies-search");
  const [open, setOpen] = useState(true);
  const search = useCompanySearch({
    profile, directory, query: query ?? "", value, active: !blocked && !picking,
    onSelect: (company) => { onSelect(company); setOpen(false); },
    onChanged: () => setOpen(true),
  });
  const { searching, suggestions, current, busy, verifying } = search;
  const listId = useId();

  // The picker gives the focus back only after it has faded out. That must not open the list again;
  // the first key or press of the person ends the wait.
  const focusReturning = useRef(false);
  useLayoutEffect(() => {
    if (picking) {
      focusReturning.current = true;
      setOpen(false);
      return;
    }
    if (!focusReturning.current) return;
    const end = (event: Event) => { if (!(event as KeyboardEvent).repeat) focusReturning.current = false; };
    window.addEventListener("keydown", end, true);
    window.addEventListener("pointerdown", end, true);
    return () => {
      window.removeEventListener("keydown", end, true);
      window.removeEventListener("pointerdown", end, true);
    };
  }, [picking]);

  return <Popover open={open} onOpenChange={setOpen}><PopoverAnchor asChild><div className="min-w-0 flex-1">
    <WrappingInput
      data-company-input
      autoFocus={active}
      value={query ?? selectedDisplay}
      // Read-only rather than disabled: a blocked field keeps focus, so the
      // record's keys still move between fields and leave edit mode.
      readOnly={blocked}
      placeholder={placeholder}
      className="text-sm"
      enterKeyHint="search"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      aria-label={placeholder}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open && suggestions.length > 0}
      aria-controls={listId}
      aria-activedescendant={open ? highlightedCompanyId(listId, search) : undefined}
      onFocus={() => { if (!focusReturning.current) setOpen(true); }}
      onClick={() => setOpen(true)}
      onValueChange={(text) => {
        search.cancel();
        setOpen(true);
        onQuery(text);
      }}
      onKeyDown={(event) => {
        const action = listAction(event, "picker");
        const completionAction = actionIn(event, "company_completion", "picker");
        if (action === "exit") { setOpen(false); return; }
        // Enter skips the typing pause, and holding it must not choose a company that has only just appeared.
        if (open && completionAction === "select" && (busy || event.repeat)) {
          event.preventDefault(); event.stopPropagation();
          search.searchNow();
          return;
        }
        if (!open || !suggestions.length || verifying) return;
        if (action === "move_next" || action === "move_previous") {
          event.preventDefault(); event.stopPropagation();
          revealHighlighted(event.currentTarget);
          search.move(action === "move_next" ? 1 : -1);
        } else if (current < 0) {
          // Enter on the recent companies leaves the field, as nothing was searched.
          if (searching && completionAction === "select") { event.preventDefault(); event.stopPropagation(); }
        } else if (completionAction === "select" || completionAction === "command_autocomplete") {
          event.preventDefault(); event.stopPropagation();
          void search.choose(suggestions[current]);
        }
      }}
    />
  </div></PopoverAnchor><PopoverContent
    align="start"
    sideOffset={4}
    className="flex max-h-[var(--radix-popover-content-available-height)] w-[min(42rem,calc(100vw-2rem))] flex-col gap-2 p-2 max-md:w-[calc(100vw-1rem)]"
    onOpenAutoFocus={(event) => event.preventDefault()}
    onCloseAutoFocus={(event) => event.preventDefault()}
    onInteractOutside={(event) => { if (event.target instanceof Element && event.target.closest("[data-company-input]")) event.preventDefault(); }}
  >
    <ModuleNotice state={modules} module={module} />
    <CompanyOptions id={listId} search={search} className="max-h-56" />
    <CompanySearchFooter search={search} createDisabled={blocked} onCreate={onCreate} />
  </PopoverContent></Popover>;
}
