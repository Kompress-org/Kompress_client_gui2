import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { translate as tr } from "@/i18n";
import { moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { CompanyOptions, CompanySearchFooter, highlightedCompanyId } from "@/records/companyPicker/CompanyOptions";
import { useCompanySearch } from "@/records/companyPicker/useCompanySearch";
import { PickDialogFrame, usePickLayout } from "@/records/components/PickDialogFrame";
import { COMPANY_DIRECTORY_MODULE, type CompanyDirectory, type CompanySelection } from "@/records/lib/companies";
import { listAction } from "@/shared/keybindings/keybindings";
import { Badge } from "@/shared/ui/badge";
import { Input } from "@/shared/ui/input";
import { revealHighlighted } from "@/shared/ui/option_reveal/optionReveal";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";

type CompanyPickPanelProps = {
  /** The profile that owns the record. */
  profile: string;
  fieldName: string;
  /** The register chosen beside the link, and its name there. */
  directory: CompanyDirectory | undefined;
  register?: string;
  initialQuery: string;
  touch: boolean;
  onSelect: (company: CompanySelection) => void;
  onCreate: () => void;
};

export function CompanyPickPanel({ profile, fieldName, directory, register, initialQuery, touch, onSelect, onCreate }: CompanyPickPanelProps) {
  const modules = useModuleConfiguration(moduleScope(profile));
  const unavailable = moduleUnavailable(modules, COMPANY_DIRECTORY_MODULE);
  const [query, setQuery] = useState(initialQuery);
  const search = useCompanySearch({ profile, directory, query, active: !unavailable, immediateQuery: initialQuery, onSelect });
  const listId = useId();
  const movedByKey = useRef(false);
  const target = tr("modules-company-directory");

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const action = listAction(event, "picker");
    if (action === "move_next" || action === "move_previous") {
      event.preventDefault();
      if (search.busy || search.verifying) return;
      movedByKey.current = true;
      revealHighlighted(event.currentTarget);
      search.move(action === "move_next" ? 1 : -1);
    } else if (action === "select") {
      event.preventDefault();
      // Holding Enter must not choose a company that has only just appeared.
      if (event.repeat) return;
      // Skips the typing pause.
      if (search.busy) search.searchNow();
      // The touch keyboard's Search key puts the keyboard away to show the list; it chooses only a company moved to.
      if (touch && !movedByKey.current) {
        event.currentTarget.blur();
        return;
      }
      const company = search.suggestions[search.current];
      if (company) void search.choose(company);
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2 rounded-md border bg-accent/40 px-2 py-1.5 text-sm">
        <Badge>{tr("record-pick-choose")}</Badge>
        <span className="min-w-0 truncate font-medium" title={`${fieldName} → ${target}`}>{fieldName} → {target}</span>
        {register && <Badge variant="secondary" className="ml-auto min-w-0"><span className="truncate" title={register}>{register}</span></Badge>}
      </div>
      <div className="relative">
        <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => { movedByKey.current = false; search.cancel(); setQuery(event.target.value); }}
          onKeyDown={handleKeyDown}
          placeholder={tr("companies-search")}
          aria-label={tr("companies-search")}
          className="pl-9 max-md:h-11 max-md:text-[max(1rem,16px)]"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={search.suggestions.length > 0}
          aria-controls={listId}
          aria-activedescendant={highlightedCompanyId(listId, search)}
        />
      </div>
      <ModuleNotice state={modules} module={COMPANY_DIRECTORY_MODULE} />
      <CompanyOptions id={listId} search={search} className="rounded-md border md:max-h-[min(60dvh,560px)]" />
      <CompanySearchFooter search={search} createDisabled={unavailable} onCreate={onCreate} />
    </div>
  );
}

/** Choosing a company for a link: the search of the company field, in the panel every other link is picked in. */
export function CompanyPickDialog({ open, onOpenChange, isPhone, onSelect, onCreate, ...panel }: Omit<CompanyPickPanelProps, "touch"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isPhone?: boolean;
}) {
  const layout = usePickLayout(isPhone);
  return (
    <PickDialogFrame open={open} onOpenChange={onOpenChange} layout={layout}
      title={tr("record-pick-title", { field: panel.fieldName })} description={tr("companies-search")}>
      {/* Mounted only while open, so every opening starts from the typed text and closing drops a verification under way. */}
      {open && <CompanyPickPanel
        {...panel}
        touch={layout.touch}
        onSelect={(company) => { onSelect(company); onOpenChange(false); }}
        onCreate={() => { onOpenChange(false); onCreate(); }}
      />}
    </PickDialogFrame>
  );
}
