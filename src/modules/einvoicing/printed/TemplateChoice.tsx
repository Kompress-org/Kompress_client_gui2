import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/utils";
import { DocumentFormat, templateKey, usableTemplates, type InvoiceTemplate } from "./model";

/** Opens the page where a template is attached. Missing without the right to attach one. */
export type OpenTemplates = ((year: string) => void) | undefined;

export function templateLabel(template: InvoiceTemplate, showProfile = true) {
  const name = showProfile ? `${template.profile_name} · ${template.template_name}` : template.template_name;
  switch (template.format) {
    case DocumentFormat.PlainText: return `${name} · ${tr("text-template-title")}`;
    case DocumentFormat.Typst: return `${name} · Typst`;
    default: return name;
  }
}

/** Names the templates of one list. The year is only said when there are several. */
export function templateLabels(templates: InvoiceTemplate[]) {
  const several = new Set(templates.map(template => template.profile_name)).size > 1;
  return (template: InvoiceTemplate) => templateLabel(template, several);
}

/** The templates that the person may not print with, and why. */
export function BlockedTemplates({ templates, className }: { templates: InvoiceTemplate[]; className?: string }) {
  const label = templateLabels(templates);
  return templates.filter(template => !template.may_use).map(template => <p key={templateKey(template)} className={cn("text-muted-foreground", className)}>
    {tr("printed-template-blocked", { name: label(template) })}
  </p>);
}

export function TemplatesLink({ year, openTemplates }: { year: string; openTemplates: OpenTemplates }) {
  return openTemplates && <Button variant="link" className="h-auto justify-self-start px-0 text-current underline" onClick={() => openTemplates(year)}>
    {tr("printed-open-templates")}
  </Button>;
}

/** Every template waits for the person, also the only one. */
export function TemplateChoice({ templates, year = "", chosen, disabled, onChoose, openTemplates }: {
  templates: InvoiceTemplate[]; year?: string; chosen?: InvoiceTemplate; disabled?: boolean;
  onChoose: (template: InvoiceTemplate) => void; openTemplates: OpenTemplates;
}) {
  const usable = usableTemplates(templates);
  const label = templateLabels(templates);
  return <div className="grid min-w-0 gap-2 text-sm">
    {usable.length > 0 && <label className="grid min-w-0 max-w-full gap-1 justify-self-start">{tr("printed-template")}
      <select className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2" disabled={disabled}
        value={chosen ? templateKey(chosen) : ""} onChange={event => {
          const picked = usable.find(template => templateKey(template) === event.target.value);
          if (picked) onChoose(picked);
        }}>
        <option value="" disabled>{tr("printed-choose-template")}</option>
        {usable.map(template => <option key={templateKey(template)} value={templateKey(template)}>{label(template)}</option>)}
      </select>
    </label>}
    <BlockedTemplates templates={templates} />
    {!templates.length && <FeedbackAlert>
      <p>{year ? tr("printed-no-template-year", { year }) : tr("printed-no-template")}</p>
    </FeedbackAlert>}
    <TemplatesLink year={chosen?.profile_name ?? year} openTemplates={openTemplates} />
  </div>;
}
