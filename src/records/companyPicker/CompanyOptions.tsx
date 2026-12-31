import { translate as tr } from "@/i18n";
import { CompanyAttribution } from "@/records/companyPicker/CompanyAttribution";
import type { CompanySearchState } from "@/records/companyPicker/useCompanySearch";
import { companyIdentity, companyLabel, CompanySource } from "@/records/lib/companies";
import { keepInputFocusOnTouch } from "@/records/lib/pickerNavigation";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import { revealOption } from "@/shared/ui/option_reveal/optionReveal";
import { useOptionReveal } from "@/shared/ui/option_reveal/useOptionReveal";
import { cn } from "@/shared/utils/utils";

const SOURCE_NAME = {
  [CompanySource.SlovakRpo]: "RPO",
  [CompanySource.CzechAres]: "ARES",
  [CompanySource.Gleif]: "GLEIF",
};

/** The id of the highlighted company, for the input that keeps the focus. */
export function highlightedCompanyId(listId: string, { suggestions, current }: CompanySearchState): string | undefined {
  return suggestions[current] ? `${listId}-${current}` : undefined;
}

/** The found or recent companies. The highlighted one stays scrolled into view. */
export function CompanyOptions({ id, search, className }: { id: string; search: CompanySearchState; className?: string }) {
  const { searching, suggestions, current, busy, verifying } = search;
  const pointAtOption = useOptionReveal(highlightedCompanyId(id, search), (option) => revealOption(document.getElementById(option)));
  if (!suggestions.length) return null;
  return <>
    {!searching && <div className="px-2 text-xs font-medium text-muted-foreground">{tr("companies-recent")}</div>}
    <div id={id} role="listbox" aria-label={tr(searching ? "modules-company-directory" : "companies-recent")} aria-busy={busy} className={cn("company-suggestions min-h-0 overflow-y-scroll", className)}>
      {suggestions.map((company, index) => <button
        key={companyIdentity(company)}
        id={`${id}-${index}`}
        type="button"
        role="option"
        tabIndex={-1}
        aria-selected={current === index}
        aria-disabled={busy || undefined}
        disabled={verifying}
        title={companyLabel(company.details)}
        className={`block w-full rounded-sm px-2 py-1 text-left text-sm max-md:py-2 [@media(pointer:coarse)]:min-h-11 ${busy ? "opacity-60" : current === index ? "bg-accent" : ""}`}
        onPointerDown={keepInputFocusOnTouch}
        onMouseMove={(event) => {
          if (!busy) pointAtOption(event.currentTarget.id);
          search.highlight(index);
        }}
        onClick={(event) => { const selection = window.getSelection(); if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return; void search.choose(company); }}
      >
        <span className="flex min-w-0 items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-medium">{company.details.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{company.key.source === CompanySource.Manual ? tr("companies-manual") : SOURCE_NAME[company.key.source]}</span>
        </span>
        <span className="block truncate text-xs text-muted-foreground">{[company.details.registration_number, company.details.country_code, company.details.address].filter(Boolean).join(" · ")}</span>
      </button>)}
    </div>
  </>;
}

/** Where the companies come from, how the search stands, and the way to a company no register has. */
export function CompanySearchFooter({ search, createDisabled, onCreate }: { search: CompanySearchState; createDisabled: boolean; onCreate: () => void }) {
  const { searching, suggestions, busy, verifying, message } = search;
  return <>
    <div className="text-xs text-muted-foreground"><CompanyAttribution sources={[...new Set(suggestions.map((company) => company.key.source))]} /></div>
    <div className="flex shrink-0 items-center justify-between gap-3 border-t pt-2">
      <Button type="button" variant="outline" size="sm" className="[@media(pointer:coarse)]:min-h-11" disabled={createDisabled || verifying} onClick={onCreate}>{tr("companies-create-manual")}</Button>
      {busy || verifying ? <LoadingStatus className="min-w-0 truncate" label={verifying ? tr("companies-verifying") : tr("msg-searching")} /> : <div role="status" className="min-w-0 truncate text-xs text-muted-foreground" title={message || undefined}>{message || (searching && !suggestions.length ? tr("msg-no-results-2") : "")}</div>}
    </div>
  </>;
}
