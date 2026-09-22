import { useTranslation } from "@/i18n";
import { Button } from "@/components/ui/button";
import { DataType, DefaultKind, FilterControl, type DatasetSnapshot, type Parameter } from "@/lib/reporting/contracts";
import { replaceAt, scalarDraft } from "@/lib/reporting/designer";
import { scalarText } from "@/lib/reporting/runtime";
import { ChoiceOption, ChoiceField, EnumField, TextField, ToggleField } from "./EditorFields";

type Props = { parameter: Parameter; onChange: (parameter: Parameter) => void; datasets?: DatasetSnapshot[] };
export function ParameterEditor({ parameter: p, onChange, datasets }: Props) {
  const { t } = useTranslation();
  const update = (change: Partial<Parameter>) => onChange({ ...p, ...change });
  const controls = Object.fromEntries(Object.entries(FilterControl).filter(([, control]) => {
    if (control === FilterControl.Select || control === FilterControl.Multiselect) return true;
    return control === ({ [DataType.Text]: FilterControl.Text, [DataType.Integer]: FilterControl.Number, [DataType.Decimal]: FilterControl.Number,
      [DataType.Date]: FilterControl.Date, [DataType.Timestamp]: FilterControl.Timestamp, [DataType.Boolean]: FilterControl.Checkbox }[p.data_type]);
  }));
  return <div className="space-y-3">
    <div className="layout-cards grid gap-3">
      <TextField label={t("reports-key")} value={p.key} onChange={(key) => update({ key })} />
      <TextField label={t("reports-label")} value={p.label} onChange={(label) => update({ label })} />
      <EnumField label={t("reports-data-type")} value={p.data_type} values={DataType} group="datatype" onChange={(data_type) => update({ data_type, control: ({ [DataType.Text]: FilterControl.Text, [DataType.Integer]: FilterControl.Number, [DataType.Decimal]: FilterControl.Number, [DataType.Date]: FilterControl.Date, [DataType.Timestamp]: FilterControl.Timestamp, [DataType.Boolean]: FilterControl.Checkbox })[data_type], multiple: false, choices: [], default_values: [], default_kind: DefaultKind.Literal, lookup: null })} />
      <EnumField label={t("reports-control")} value={p.control} values={controls} group="control" onChange={(control) => update({ control, multiple: control === FilterControl.Multiselect, default_values: [], default_kind: DefaultKind.Literal, choices: [], lookup: null })} />
    </div>
    <ToggleField label={t("reports-required")} value={p.required} onChange={(required) => update({ required })} />
    {p.data_type === DataType.Date && !p.multiple && <EnumField label={t("reports-default-kind")} value={p.default_kind} values={DefaultKind} group="default" onChange={(default_kind) => update({ default_kind, default_values: [] })} />}
    {p.default_kind === DefaultKind.Literal && <div className="space-y-2">
      {p.default_values.map((value, index) => <div key={index} className="flex flex-wrap items-end gap-2">
        {p.data_type === DataType.Boolean ? <ChoiceField label={t("reports-default-value")} value={scalarText(value)} onChange={([text]) => update({ default_values: replaceAt(p.default_values, index, scalarDraft(p.data_type, text)) })}><ChoiceOption value="false">{t("reports-no")}</ChoiceOption><ChoiceOption value="true">{t("reports-yes")}</ChoiceOption></ChoiceField>
          : <TextField type={p.data_type === DataType.Date ? "date" : p.data_type === DataType.Timestamp ? "datetime-local" : undefined} label={t("reports-default-value")} value={scalarText(value)} onChange={(text) => update({ default_values: replaceAt(p.default_values, index, scalarDraft(p.data_type, text)) })} />}
        <Button type="button" variant="ghost" onClick={() => update({ default_values: p.default_values.filter((_, current) => current !== index) })}>{t("reports-remove")}</Button>
      </div>)}
      <Button type="button" variant="outline" size="sm" disabled={!p.multiple && p.default_values.length > 0} onClick={() => update({ default_values: [...p.default_values, scalarDraft(p.data_type, p.data_type === DataType.Boolean ? "false" : "")] })}>{t("reports-add-default")}</Button>
    </div>}
    {(p.control === FilterControl.Select || p.control === FilterControl.Multiselect) && <div className="space-y-3">
      {datasets && <ChoiceField label={t("reports-choice-source")} value={p.lookup?.dataset_id ?? ""} onChange={([id]) => update({ choices: [], lookup: id ? { dataset_id: id, value_field: "", label_field: "" } : null })}>
        <ChoiceOption value="">{t("reports-static-choices")}</ChoiceOption>{datasets.map((dataset) => <ChoiceOption key={dataset.dataset_id} value={dataset.dataset_id}>{dataset.definition.title}</ChoiceOption>)}
      </ChoiceField>}
      {p.lookup ? <div className="layout-fields grid gap-3">{(["value_field", "label_field"] as const).map((field) => <ChoiceField key={field} label={t(`reports-${field}`)} value={p.lookup![field]} onChange={([value]) => update({ lookup: { ...p.lookup!, [field]: value } })}>
        <ChoiceOption value="">{t("reports-choose-value")}</ChoiceOption>{datasets?.find((dataset) => dataset.dataset_id === p.lookup?.dataset_id)?.definition.columns.filter((column) => field === "label_field" || column.data_type === p.data_type).map((column) => <ChoiceOption key={column.key} value={column.key}>{column.label}</ChoiceOption>)}
      </ChoiceField>)}</div> : <>
        {p.choices.map((choice, index) => <div key={index} className="flex flex-wrap items-end gap-2">
          <TextField label={t("reports-label")} value={choice.label} onChange={(label) => update({ choices: replaceAt(p.choices, index, { ...choice, label }) })} />
          {p.data_type === DataType.Boolean ? <ChoiceField label={t("reports-choice-value")} value={scalarText(choice.value)} onChange={([value]) => update({ choices: replaceAt(p.choices, index, { ...choice, value: scalarDraft(p.data_type, value) }) })}><ChoiceOption value="false">{t("reports-no")}</ChoiceOption><ChoiceOption value="true">{t("reports-yes")}</ChoiceOption></ChoiceField>
            : <TextField type={p.data_type === DataType.Date ? "date" : p.data_type === DataType.Timestamp ? "datetime-local" : undefined} label={t("reports-choice-value")} value={scalarText(choice.value)} onChange={(value) => update({ choices: replaceAt(p.choices, index, { ...choice, value: scalarDraft(p.data_type, value) }) })} />}
          <Button variant="ghost" onClick={() => update({ choices: p.choices.filter((_, current) => current !== index) })}>{t("reports-remove")}</Button>
        </div>)}
        <Button variant="outline" size="sm" onClick={() => update({ choices: [...p.choices, { label: "", value: scalarDraft(p.data_type, "") }] })}>{t("reports-add-choice")}</Button>
      </>}
    </div>}
  </div>;
}
