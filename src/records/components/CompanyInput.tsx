import { actionIn, listAction } from "@/shared/keybindings/keybindings";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { recordsApi } from "@/records/api";
import { WrappingInput } from "@/shared/ui/wrapping-input";
import { Popover, PopoverAnchor, PopoverContent } from "@/shared/ui/popover";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { revealOption } from "@/shared/ui/option_reveal/optionReveal";
import { useOptionReveal } from "@/shared/ui/option_reveal/useOptionReveal";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { moduleScope } from "@/modules/shared/modules";
import { companyIdentity, companyLabel, COMPANY_DIRECTORY_MODULE, CompanyDirectory, CompanySource, initialCompanyHighlight, rankCompanySuggestions, type CompanySuggestion, type CompanySelection } from "@/records/lib/companies";
import { translate as tr, translateError } from "@/i18n";
import { keepInputFocusOnTouch } from "@/records/lib/pickerNavigation";
import { recentCompanies, visitedCompanyIds } from "@/records/recentCompanies/recentCompanies";
import { useWorkspace } from "@/workspace/store";

export function CompanyAttribution({ sources }: { sources: CompanySource[] }) {
  return <>{sources.map((source) => <span key={source}>
    {source === CompanySource.SlovakRpo ? <>{uiMessage("ui-message-830ed8e29e6b")} <a className="underline" href="https://rpo.minv.sk/" target="_blank" rel="noreferrer">rpo.minv.sk</a></>
      : source === CompanySource.CzechAres ? <>{uiMessage("ui-message-8f63d35f56fa")} <a className="underline" href="https://ares.gov.cz/" target="_blank" rel="noreferrer">ares.gov.cz</a></>
      : source === CompanySource.Manual ? tr("companies-manual") : <>GLEIF<Hint id="companies-lei-coverage" /> · <a className="underline" href="https://www.gleif.org/" target="_blank" rel="noreferrer">gleif.org</a> · CC0</>}
    {" "}
  </span>)}</>;
}

export function CompanyInput({ profile, active, directory, problem, value, query, selectedDisplay, onQuery, onSelect, onCreate }: {
  profile: string;
  active: boolean;
  directory: CompanyDirectory | undefined;
  problem?: ReactNode;
  /** The id of the linked company. A change made elsewhere, as in the choose panel, drops a choice still being verified. */
  value: string;
  query: string | undefined;
  selectedDisplay: string;
  onQuery: (query: string) => void;
  onSelect: (selection: CompanySelection) => void;
  onCreate: () => void;
}) {
  const modules = useModuleConfiguration(moduleScope(profile));
  const module = COMPANY_DIRECTORY_MODULE;
  const blocked = !active || moduleUnavailable(modules, module);
  const placeholder = tr("companies-search");
  // The server searches from two characters on. Until then the recent companies are offered.
  const searching = (query?.trim().length ?? 0) >= 2;
  const [recent, setRecent] = useState<CompanySuggestion[]>([]);
  const [found, setFound] = useState<CompanySuggestion[]>([]);
  // The chosen company with the details its register has now, to be looked at and chosen again.
  const [changed, setChanged] = useState<CompanySuggestion>();
  const suggestions = changed ? [changed] : searching ? found : rankCompanySuggestions(recent, query ?? "");
  const [highlighted, setHighlighted] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(true);
  const sequence = useRef(0);
  // Runs the search still waiting for a typing pause.
  const searchNow = useRef<() => void>(undefined);
  // The previous companies stay, greyed and not choosable, until the new ones arrive.
  const current = busy ? -1 : highlighted;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const listId = useId();
  const activeOptionId = open && suggestions[current] ? `${listId}-${current}` : undefined;
  const pointAtOption = useOptionReveal(activeOptionId, (id) => revealOption(document.getElementById(id)));

  useEffect(() => {
    if (blocked || searching) return;
    let cancelled = false;
    const { recentRecords, selectedProfile } = useWorkspace.getState();
    void recentCompanies(profile, directory, visitedCompanyIds(recentRecords, profile, selectedProfile))
      .catch(() => [])
      .then((companies) => { if (!cancelled) setRecent(companies); });
    return () => { cancelled = true; };
  }, [profile, directory, blocked, searching]);

  useLayoutEffect(() => {
    const request = ++sequence.current;
    setVerifying(false);
    setBusy(false);
    setMessage("");
    setHighlighted(-1);
    setChanged(undefined);
    if (blocked || !query || !searching) {
      setFound([]);
      return;
    }
    setBusy(true);
    const search = async () => {
      window.clearTimeout(timer);
      searchNow.current = undefined;
      try {
        const response = await recordsApi.searchCompanies(profile, directory, query);
        if (request !== sequence.current) return;
        const ranked = rankCompanySuggestions(response.suggestions, query);
        setFound(ranked);
        setHighlighted(initialCompanyHighlight(ranked, query));
        if (response.registry_unavailable) setMessage(tr("companies-registry-unavailable"));
      } catch (error) {
        if (request !== sequence.current) return;
        setFound([]);
        setMessage(translateError(error));
      } finally {
        if (request === sequence.current) setBusy(false);
      }
    };
    const timer = window.setTimeout(search, 300);
    searchNow.current = search;
    return () => { window.clearTimeout(timer); searchNow.current = undefined; sequence.current += 1; };
  }, [profile, directory, query, value, blocked]);

  useEffect(() => () => { sequence.current += 1; }, []);

  async function choose(company: CompanySuggestion) {
    if (busy || verifying || blocked) return;
    const request = ++sequence.current;
    setVerifying(true);
    setBusy(false);
    setMessage(tr("companies-verifying"));
    try {
      const result = await recordsApi.selectCompany(profile, company);
      if (request !== sequence.current) return;
      if (result.preview_changed) {
        setChanged({ key: company.key, details: result.details });
        setHighlighted(0);
        setMessage(tr("companies-details-changed"));
        setOpen(true);
      } else {
        selectRef.current(result);
        setFound([]);
        setChanged(undefined);
        setHighlighted(-1);
        setMessage("");
        setOpen(false);
      }
    } catch (error) {
      if (request === sequence.current) setMessage(translateError(error));
    } finally {
      if (request === sequence.current) setVerifying(false);
    }
  }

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
      aria-activedescendant={activeOptionId}
      onFocus={() => setOpen(true)}
      onClick={() => setOpen(true)}
      onValueChange={(text) => {
        sequence.current += 1;
        setHighlighted(-1);
        setVerifying(false);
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
          searchNow.current?.();
          return;
        }
        if (!open || !suggestions.length || verifying) return;
        if (action === "move_next" || action === "move_previous") {
          event.preventDefault(); event.stopPropagation();
          setHighlighted((current) => action === "move_next" ? (current + 1) % suggestions.length : current <= 0 ? suggestions.length - 1 : current - 1);
        } else if (current < 0) {
          // Enter on the recent companies leaves the field, as nothing was searched.
          if (searching && completionAction === "select") { event.preventDefault(); event.stopPropagation(); }
        } else if (completionAction === "select" || completionAction === "command_autocomplete") {
          event.preventDefault(); event.stopPropagation();
          void choose(suggestions[current]);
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
    {problem}
    <ModuleNotice state={modules} module={module} />
    {!searching && suggestions.length > 0 && <div className="px-2 text-xs font-medium text-muted-foreground">{tr("companies-recent")}</div>}
    {suggestions.length > 0 && <div id={listId} role="listbox" aria-label={tr(searching ? "modules-company-directory" : "companies-recent")} className="company-suggestions max-h-56 min-h-0 overflow-y-scroll">
      {suggestions.map((company, index) => <button
        key={companyIdentity(company)}
        id={`${listId}-${index}`}
        type="button"
        role="option"
        aria-selected={current === index}
        aria-disabled={busy || undefined}
        disabled={verifying}
        title={companyLabel(company.details)}
        className={`block w-full rounded-sm px-2 py-1 text-left text-sm max-md:py-2 [@media(pointer:coarse)]:min-h-11 ${busy ? "opacity-60" : current === index ? "bg-accent" : ""}`}
        onPointerDown={keepInputFocusOnTouch}
        onMouseMove={(event) => {
          if (!busy) pointAtOption(event.currentTarget.id);
          setHighlighted(index);
        }}
        onClick={(event) => { const selection = window.getSelection(); if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return; void choose(company); }}
      >
        <span className="flex min-w-0 items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-medium">{company.details.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{company.key.source === CompanySource.Manual ? tr("companies-manual") : company.key.source === CompanySource.SlovakRpo ? "RPO" : company.key.source === CompanySource.CzechAres ? "ARES" : "GLEIF"}</span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">{[company.details.registration_number, company.details.country_code, company.details.address].filter(Boolean).join(" · ")}</span>
      </button>)}
    </div>}
    <div className="text-xs text-muted-foreground"><CompanyAttribution sources={[...new Set(suggestions.map((company) => company.key.source))]} /></div>
    <div className="flex shrink-0 items-center justify-between gap-3 border-t pt-2">
      <Button type="button" variant="outline" size="sm" className="[@media(pointer:coarse)]:min-h-11" disabled={!active || verifying || moduleUnavailable(modules, module)} onClick={onCreate}>{tr("companies-create-manual")}</Button>
      {busy || verifying ? <LoadingStatus className="min-w-0 truncate" label={verifying ? tr("companies-verifying") : tr("msg-searching")} /> : <div role="status" className="min-w-0 truncate text-xs text-muted-foreground">{message || (searching && !suggestions.length ? tr("msg-no-results-2") : "")}</div>}
    </div>
  </PopoverContent></Popover>;
}
