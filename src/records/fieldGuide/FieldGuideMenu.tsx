import { useEffect, useState } from "react";
import { ChevronRight, ChevronUp, CircleHelp, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { guideMatches, type FieldGuide } from "@/records/fieldGuide/guide";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";

/** The described meaning of a column, never cut and with the author's line breaks. */
export function FieldGuideText({ guide }: { guide: FieldGuide }) {
  return (
    <div className="record-text space-y-2 text-sm">
      {guide.texts.map((text) => <p key={text} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>)}
    </div>
  );
}

function GuideBody({ guide }: { guide: FieldGuide }) {
  return (
    <div className="space-y-2">
      <FieldGuideText guide={guide} />
      {guide.choices.length > 0 && (
        <div className="space-y-1 text-sm">
          <div className="text-xs text-muted-foreground">{tr("field-guide-choices")}</div>
          <ul className="flex flex-wrap gap-1">
            {guide.choices.map(({ value, label }) => (
              <li key={value} className="rounded border bg-muted px-1.5 [overflow-wrap:anywhere]">
                {label && label !== value ? `${value} · ${label}` : value}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The guide of the active field in full, then every other described field of the table to open or search. */
export function FieldGuidePanel({ guides, activeKey, close }: { guides: FieldGuide[]; activeKey: string | undefined; close: () => void }) {
  const [query, setQuery] = useState("");
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const needle = query.trim().toLocaleLowerCase();
  const shown = guides.filter((guide) => guideMatches(guide, needle));
  const active = shown.find((guide) => guide.dataKey === activeKey);
  const others = shown.filter((guide) => guide !== active);

  function toggle(dataKey: string) {
    const next = new Set(toggled);
    if (!next.delete(dataKey)) next.add(dataKey);
    setToggled(next);
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <Input type="search" value={query} aria-label={tr("field-guide-search")} placeholder={tr("field-guide-search")}
          onChange={(event) => { setQuery(event.target.value); setToggled(new Set()); }} />
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tr("import-progress-done-close")} onClick={close}><X /></Button>
      </div>
      <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain">
        {!shown.length && <p className="p-2 text-sm text-muted-foreground">{tr("msg-no-results")}</p>}
        {active && (
          <section aria-label={active.name} className="space-y-1.5 px-1">
            <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{active.name}</h3>
            <GuideBody guide={active} />
          </section>
        )}
        {others.length > 0 && (
          <section className={active ? "border-t pt-3" : undefined}>
            {active && <h3 className="mb-1 px-1 text-xs font-medium text-muted-foreground">{tr("field-guide-others")}</h3>}
            {others.map((guide) => (
              // A search opens what it found, so the matching text is seen at once.
              <Collapsible key={guide.dataKey} open={toggled.has(guide.dataKey) !== !!needle} onOpenChange={() => toggle(guide.dataKey)}>
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="group h-auto min-h-8 w-full justify-start px-1 text-left whitespace-normal">
                    <ChevronRight className="shrink-0 transition-transform group-data-[state=open]:rotate-90" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{guide.name}</span>
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-1 pr-1 pb-3 pl-7"><GuideBody guide={guide} /></CollapsibleContent>
              </Collapsible>
            ))}
          </section>
        )}
      </div>
    </>
  );
}

/** Opens the guides of a table from the bar below its form. */
export function FieldGuideMenu({ guides, activeKey, tabActive }: { guides: FieldGuide[]; activeKey: string | undefined; tabActive: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!tabActive) setOpen(false); }, [tabActive]);
  const active = guides.find((guide) => guide.dataKey === activeKey);
  const title = active ? tr("field-guide-title", { column: active.name }) : tr("field-guide");
  return (
    <Popover open={tabActive && open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" title={title}>
          <CircleHelp className={`size-3.5 ${active ? "" : "text-muted-foreground"}`} />{tr("field-guide")}<ChevronUp className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" aria-label={title}
        className="flex max-h-[min(34rem,var(--radix-popover-content-available-height))] w-[min(30rem,calc(100vw-2rem))] flex-col gap-3 p-3">
        <FieldGuidePanel guides={guides} activeKey={activeKey} close={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
