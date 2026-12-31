import type { IssueClosure } from "@/documents/api";
import type { PostingChoice } from "@/documents/lib/invoiceTemplates";
import { translate as tr } from "@/i18n";

/** Issuing the document can close its record through a posting. The form saves the rule with the template. */
export function ClosingRule({ table, value, choices, disabled, onChange }: {
  table: string; value?: IssueClosure | null; choices: PostingChoice[]; disabled: boolean;
  onChange: (rule: IssueClosure | null) => void;
}) {
  const selected = value ? choices.findIndex(c => c.state_column === value.state_column && c.posting_table === value.posting_table
    && c.posting_column === value.posting_column && c.link_column === value.link_column) : undefined;
  const posting = selected === undefined ? undefined : choices[selected];
  return <fieldset disabled={disabled} className="min-w-0 space-y-2">
    <legend className="mb-2 font-medium">{tr("documents-close-rule")}</legend>
    <label className="grid gap-1">{tr("documents-close-posting")}
      <select className="min-w-0 rounded border bg-background p-2" value={selected ?? ""} onChange={event => {
        const choice = event.target.value === "" ? undefined : choices[Number(event.target.value)];
        onChange(choice ? { posting_table: choice.posting_table, posting_column: choice.posting_column, link_column: choice.link_column,
          state_column: choice.state_column, when_state: "", final_state: "" } : null);
      }}>
        <option value="">{tr("documents-close-none")}</option>
        {selected === -1 && <option value="-1" disabled>{value!.posting_table}.{value!.posting_column}</option>}
        {choices.map((choice, i) => <option key={i} value={i}>
          {choice.posting_table}.{choice.posting_column} ({choice.link_column}) → {table}.{choice.state_column}
        </option>)}
      </select>
    </label>
    {value && posting && ([["when_state", "documents-close-when", posting.states], ["final_state", "documents-close-final", posting.finals]] as const)
      .map(([key, label, states]) => <label key={key} className="grid gap-1">{tr(label)}
        <select className="min-w-0 rounded border bg-background p-2" value={value[key]} onChange={event => onChange({ ...value, [key]: event.target.value })}>
          <option value="" disabled>…</option>
          {states.map(state => <option key={state} value={state}>{posting.labels?.[state] ?? state}</option>)}
        </select>
      </label>)}
    {choices.length === 0 && <p className="text-muted-foreground">{tr("documents-close-needs-posting", { table })}</p>}
  </fieldset>;
}
