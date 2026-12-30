import type { ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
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

/** One template is only named, several wait for the person. `children` says what is possible without any. */
export function TemplateChoice({ templates, year = "", chosen, disabled, onChoose, openTemplates, children }: {
  templates: InvoiceTemplate[]; year?: string; chosen?: InvoiceTemplate; disabled?: boolean;
  onChoose: (template: InvoiceTemplate) => void; openTemplates: OpenTemplates; children?: ReactNode;
}) {
  const usable = usableTemplates(templates);
  const several = new Set(templates.map(template => template.profile_name)).size > 1;
  const label = (template: InvoiceTemplate) => templateLabel(template, several);
  return <div className="grid min-w-0 gap-2 text-sm">
    {usable.length === 1 && chosen && <p>{tr("printed-template")} · <bdi className="font-medium">{label(chosen)}</bdi></p>}
    {(usable.length > 1 || usable.length === 1 && !chosen) && <label className="grid min-w-0 max-w-full gap-1 justify-self-start">{tr("printed-template")}
      <select className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2" disabled={disabled}
        value={chosen ? templateKey(chosen) : ""} onChange={event => {
          const picked = usable.find(template => templateKey(template) === event.target.value);
          if (picked) onChoose(picked);
        }}>
        <option value="" disabled>{tr("printed-choose-template")}</option>
        {usable.map(template => <option key={templateKey(template)} value={templateKey(template)}>{label(template)}</option>)}
      </select>
    </label>}
    {templates.filter(template => !template.may_use).map(template => <p key={templateKey(template)} className="text-muted-foreground">
      {tr("printed-template-blocked", { name: label(template) })}
    </p>)}
    {!templates.length && <FeedbackAlert>
      <p>{year ? tr("printed-no-template-year", { year }) : tr("printed-no-template")}</p>
      {children}
      {openTemplates && <Button variant="link" className="h-auto px-0 text-current underline" onClick={() => openTemplates(year)}>
        {tr("printed-open-templates")}
      </Button>}
    </FeedbackAlert>}
  </div>;
}
