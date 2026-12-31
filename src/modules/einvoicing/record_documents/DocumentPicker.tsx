import { isLanguage, translate as tr, type Language } from "@/i18n";
import type { InvoiceTemplate } from "../printed/model";
import { BlockedTemplates, TemplatesLink, type OpenTemplates } from "../printed/TemplateChoice";
import type { PrintChoice } from "./api";
import { invoiceActionLabel, issueChoices, languageNames } from "./model";

const field = "grid min-w-0 max-w-full gap-1 justify-self-start text-sm";
const list = "h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2";

/** The language of a standard document. It stands beside every one of them. */
export function LanguageChoice({ language, disabled, onChoose }: {
  language: Language; disabled?: boolean; onChoose: (language: Language) => void;
}) {
  return <label className={field}>{tr("record-docs-language")}
    <select className={list} disabled={disabled} value={language} onChange={event => {
      const { value } = event.target;
      if (isLanguage(value)) onChoose(value);
    }}>
      {Object.entries(languageNames).map(([value, name]) => <option key={value} value={value}>{tr(name)}</option>)}
    </select>
  </label>;
}

/** What is archived at issue: the standard invoice or a template, all in one list. Nothing is picked for the person, also when
 * there is only one template or none. */
export function IssueChoice({ templates, year, chosen, language, disabled, onChoose, onLanguage, openTemplates }: {
  templates: InvoiceTemplate[]; year: string; chosen?: PrintChoice; language: Language; disabled?: boolean;
  onChoose: (choice: PrintChoice) => void; onLanguage: (language: Language) => void; openTemplates: OpenTemplates;
}) {
  const choices = issueChoices(templates).map(choice => {
    const name = invoiceActionLabel(choice, templates);
    return { choice, value: JSON.stringify(choice), label: choice.kind === "standard" ? tr("record-docs-standard", { name }) : name };
  });
  return <div className="grid min-w-0 gap-2 text-sm">
    <label className={field}>{tr("record-docs-layout")}
      <select className={list} disabled={disabled} value={chosen ? JSON.stringify(chosen) : ""} onChange={event => {
        const picked = choices.find(({ value }) => value === event.target.value);
        if (picked) onChoose(picked.choice);
      }}>
        <option value="" disabled>{tr("record-docs-choose")}</option>
        {choices.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {chosen?.kind === "standard" && <LanguageChoice language={language} disabled={disabled} onChoose={onLanguage} />}
    <BlockedTemplates templates={templates} />
    <TemplatesLink year={chosen?.kind === "template" ? chosen.template.profile_name : year} openTemplates={openTemplates} />
  </div>;
}
