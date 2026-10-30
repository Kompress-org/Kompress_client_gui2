import { actionIn, listAction } from "@/lib/keybindings";
import { translate as uiMessage } from "@/i18n";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api } from "@/api/tauri";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { LoadingStatus } from "@/components/layout/LoadingStatus";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
import { companyIdentity, companyLabel, COMPANY_DIRECTORY_MODULE, CompanyDirectory, CompanySource, initialCompanyHighlight, rankCompanySuggestions, type CompanySuggestion } from "@/lib/forms/companies";
import { translate as tr, translateError } from "@/i18n";

export function CompanyAttribution({ directory }: { directory: CompanyDirectory | undefined }) {
  return <>{directory === CompanyDirectory.SkCz
      ? <>{uiMessage("ui-message-830ed8e29e6b")} <a className="underline" href="https://rpo.minv.sk/" target="_blank" rel="noreferrer">rpo.minv.sk</a>  {uiMessage("ui-message-8f63d35f56fa")} <a className="underline" href="https://ares.gov.cz/" target="_blank" rel="noreferrer">ares.gov.cz</a></>
      : directory === CompanyDirectory.Manual ? tr("companies-manual") : directory === CompanyDirectory.International ? <>GLEIF · <a className="underline" href="https://www.gleif.org/" target="_blank" rel="noreferrer">gleif.org</a> · CC0 · {tr("companies-lei-coverage")}</> : null}</>;
}

export function CompanyInput({ profile, active, directory, problem, query, selectedDisplay, onQuery, onSelect, onCreate }: {
  profile: string;
  active: boolean;
  directory: CompanyDirectory | undefined;
  problem?: ReactNode;
  query: string | undefined;
  selectedDisplay: string;
  onQuery: (query: string) => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
}) {
  const modules = useModuleConfiguration(moduleScope(profile));
  const module = COMPANY_DIRECTORY_MODULE;
  const blocked = !active || !directory || moduleUnavailable(modules, module);
  const sourceLabel = (source: CompanyDirectory) => tr(source === CompanyDirectory.SkCz ? "modules-companies-sk-cz" : source === CompanyDirectory.International ? "modules-companies" : "companies-manual");
  const placeholder = tr(directory === CompanyDirectory.International ? "companies-search-international" : "companies-search");
  const [suggestions, setSuggestions] = useState<CompanySuggestion[]>([]);
  const [highlighted, setHighlighted] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(true);
  const sequence = useRef(0);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const listId = useId();

  useEffect(() => {
    const request = ++sequence.current;
    setVerifying(false);
    setBusy(false);
    setMessage("");
    if (blocked || !directory || !query?.trim()) {
      setSuggestions([]);
      setHighlighted(-1);
      return;
    }
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.searchCompanies(profile, directory, query);
        if (request !== sequence.current) return;
        const ranked = rankCompanySuggestions(response.suggestions, query);
        setSuggestions(ranked);
        setHighlighted(initialCompanyHighlight(ranked, query));
        if (response.registry_unavailable) setMessage(tr("companies-registry-unavailable"));
      } catch (error) {
        if (request === sequence.current) setMessage(translateError(error));
      } finally {
        if (request === sequence.current) setBusy(false);
      }
    }, 300);
    return () => { window.clearTimeout(timer); sequence.current += 1; };
  }, [profile, directory, query, blocked]);

  useEffect(() => () => { sequence.current += 1; }, []);

  async function choose(company: CompanySuggestion) {
    if (verifying || blocked || !directory) return;
    const request = ++sequence.current;
    setVerifying(true);
    setBusy(false);
    setMessage(tr("companies-verifying"));
    try {
      const result = await api.selectCompany(profile, directory, company);
      if (request !== sequence.current) return;
      if (result.preview_changed) {
        setSuggestions([{ key: company.key, details: result.details }]);
        setHighlighted(0);
        setMessage(tr("companies-details-changed"));
        setOpen(true);
      } else {
        selectRef.current(result.id);
        setSuggestions([]);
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
    <Input
      data-company-input
      autoFocus
      value={query ?? selectedDisplay}
      disabled={blocked}
      placeholder={placeholder}
      aria-label={placeholder}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open && suggestions.length > 0}
      aria-controls={listId}
      aria-activedescendant={open && suggestions[highlighted] ? `${listId}-${highlighted}` : undefined}
      onFocus={() => setOpen(true)}
      onClick={() => setOpen(true)}
      onChange={(event) => {
        sequence.current += 1;
        setHighlighted(-1);
        setVerifying(false);
        setOpen(true);
        onQuery(event.target.value);
      }}
      onKeyDown={(event) => {
        const action = listAction(event, "picker");
        const completionAction = actionIn(event, "company_completion", "company_completion_end", "picker");
        const completionAtEnd = actionIn(event, "company_completion") === undefined
          && actionIn(event, "company_completion_end") === "accept_company_completion";
        if (action === "exit" && open) { event.stopPropagation(); setOpen(false); return; }
        if (!open || !suggestions.length || verifying) return;
        if (action === "move_next" || action === "move_previous") {
          event.preventDefault(); event.stopPropagation();
          setHighlighted((current) => action === "move_next" ? (current + 1) % suggestions.length : current <= 0 ? suggestions.length - 1 : current - 1);
        } else if (highlighted < 0) {
          if (completionAction === "select") { event.preventDefault(); event.stopPropagation(); }
        } else if (completionAction === "select" || completionAction === "command_autocomplete" || (completionAction === "accept_company_completion" && (!completionAtEnd || (event.currentTarget.selectionStart === event.currentTarget.value.length && event.currentTarget.selectionEnd === event.currentTarget.value.length)))) {
          event.preventDefault(); event.stopPropagation();
          void choose(suggestions[highlighted]);
        }
      }}
    />
  </div></PopoverAnchor><PopoverContent
    align="start"
    sideOffset={4}
    className="flex max-h-[var(--radix-popover-content-available-height)] w-[min(42rem,calc(100vw-2rem))] flex-col gap-2 p-2"
    onOpenAutoFocus={(event) => event.preventDefault()}
    onCloseAutoFocus={(event) => event.preventDefault()}
    onInteractOutside={(event) => { if (event.target instanceof Element && event.target.closest("[data-company-input]")) event.preventDefault(); }}
  >
    {problem}
    <ModuleNotice state={modules} module={module} />
    {!directory && <p role="status">{tr("companies-choose-source-first")}</p>}
    {suggestions.length > 0 && <div id={listId} role="listbox" aria-label={directory ? sourceLabel(directory) : tr("modules-company-directory")} className="company-suggestions max-h-56 min-h-0 overflow-y-scroll">
      {suggestions.map((company, index) => <button
        key={companyIdentity(company)}
        id={`${listId}-${index}`}
        type="button"
        role="option"
        aria-selected={highlighted === index}
        disabled={verifying}
        title={companyLabel(company.details)}
        className={`block w-full rounded-sm px-2 py-1 text-left text-sm ${highlighted === index ? "bg-accent" : ""}`}
        onMouseMove={() => setHighlighted(index)}
        onClick={(event) => { const selection = window.getSelection(); if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return; void choose(company); }}
      >
        <span className="flex min-w-0 items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-medium">{company.details.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{company.key.source === CompanySource.Manual ? tr("companies-manual") : company.key.source === CompanySource.SlovakRpo ? "RPO" : company.key.source === CompanySource.CzechAres ? "ARES" : "GLEIF"}</span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">{[company.details.registration_number, company.details.country_code, company.details.address].filter(Boolean).join(" · ")}</span>
      </button>)}
    </div>}
    <div className="flex shrink-0 items-center justify-between gap-3 border-t pt-2">
      <Button type="button" variant="outline" size="sm" disabled={!active || verifying || moduleUnavailable(modules, module)} onClick={onCreate}>{tr("companies-create-manual")}</Button>
      {busy || verifying ? <LoadingStatus className="min-w-0 truncate" label={verifying ? tr("companies-verifying") : tr("msg-searching")} /> : <div role="status" className="min-w-0 truncate text-xs text-muted-foreground">{message || (query && !suggestions.length ? tr("msg-no-results-2") : "")}</div>}
    </div>
  </PopoverContent></Popover>;
}
