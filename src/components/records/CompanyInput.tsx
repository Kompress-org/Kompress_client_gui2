import { translate as uiMessage } from "@/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ModuleNotice, moduleUnavailable } from "@/components/modules/ModuleNotice";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { moduleScope } from "@/lib/modules";
import { companyIdentity, companyLabel, COMPANY_DIRECTORY_MODULE, CompanyDirectory, CompanySource, type CompanySuggestion } from "@/lib/forms/companies";
import { translate as tr, translateError } from "@/i18n";

export function CompanyInput({ profile, active, directory, query, selectedDisplay, onQuery, onSelect, onCreate }: {
  profile: string;
  active: boolean;
  directory: CompanyDirectory | undefined;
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
  const [highlighted, setHighlighted] = useState(0);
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
    setSuggestions([]);
    setHighlighted(0);
    setVerifying(false);
    setBusy(false);
    setMessage("");
    if (blocked || !directory || !query?.trim()) return;
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.searchCompanies(profile, directory, query);
        if (request !== sequence.current) return;
        setSuggestions(response.suggestions);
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

  return <div className="min-w-0 flex-1 space-y-2">
    <ModuleNotice state={modules} module={module} />
    {!directory && <p role="status">{tr("companies-choose-source-first")}</p>}
    <Input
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
      onChange={(event) => {
        sequence.current += 1;
        setSuggestions([]);
        setVerifying(false);
        setOpen(true);
        onQuery(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); return; }
        if (!open || !suggestions.length || verifying) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); event.stopPropagation();
          setHighlighted((current) => (current + (event.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
        } else if (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey) || (event.key === "ArrowRight" && event.currentTarget.selectionStart === event.currentTarget.value.length && event.currentTarget.selectionEnd === event.currentTarget.value.length)) {
          event.preventDefault(); event.stopPropagation();
          void choose(suggestions[highlighted]);
        }
      }}
    />
    {open && suggestions.length > 0 && <div id={listId} role="listbox" aria-label={directory ? sourceLabel(directory) : tr("modules-company-directory")} className="max-h-64 overflow-auto rounded-md border">
      {suggestions.map((company, index) => <button
        key={companyIdentity(company)}
        id={`${listId}-${index}`}
        type="button"
        role="option"
        aria-selected={highlighted === index}
        disabled={verifying}
        className={`block w-full px-3 py-2 text-left text-sm ${highlighted === index ? "bg-accent" : ""}`}
        onMouseDown={(event) => event.preventDefault()}
        onMouseEnter={() => setHighlighted(index)}
        onClick={() => void choose(company)}
      >
        <span className="font-medium">{companyLabel(company.details)}</span>
        <span className="ml-2 text-xs text-muted-foreground">{company.key.source === CompanySource.Manual ? tr("companies-manual") : company.key.source === CompanySource.SlovakRpo ? "RPO" : company.key.source === CompanySource.CzechAres ? "ARES" : "GLEIF"}</span>
      </button>)}
    </div>}
    <div role="status" className="text-xs text-muted-foreground">{busy ? tr("msg-searching") : message || (query && !suggestions.length ? tr("msg-no-results-2") : "")}</div>
    <Button type="button" variant="outline" size="sm" disabled={!active || verifying || moduleUnavailable(modules, module)} onClick={onCreate}>{tr("companies-create-manual")}</Button>
    <p className="text-xs text-muted-foreground">{directory === CompanyDirectory.SkCz
      ? <>{uiMessage("ui-message-830ed8e29e6b")} <a className="underline" href="https://rpo.minv.sk/" target="_blank" rel="noreferrer">rpo.minv.sk</a>  {uiMessage("ui-message-8f63d35f56fa")} <a className="underline" href="https://ares.gov.cz/" target="_blank" rel="noreferrer">ares.gov.cz</a></>
      : directory === CompanyDirectory.Manual ? tr("companies-manual") : directory === CompanyDirectory.International ? <>GLEIF · <a className="underline" href="https://www.gleif.org/" target="_blank" rel="noreferrer">gleif.org</a> · CC0 · {tr("companies-lei-coverage")}</> : null}</p>
  </div>;
}
