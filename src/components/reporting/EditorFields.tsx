import { useId, type ReactNode } from "react";
import { useTranslation } from "@/i18n";
import { Input } from "@/components/ui/input";

export function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  const id = useId();
  return <label className="block space-y-1 text-sm" htmlFor={id}><span>{label}</span><Input id={id} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>;
}
export function ChoiceField({ label, value, onChange, children, multiple = false }: { label: string; value: string | string[]; onChange: (value: string[]) => void; children: ReactNode; multiple?: boolean }) {
  const id = useId();
  return <label className="block space-y-1 text-sm" htmlFor={id}><span>{label}</span><select id={id} className="w-full rounded-md border bg-background px-3 py-2 text-sm" multiple={multiple} value={value} onChange={(event) => onChange([...event.currentTarget.selectedOptions].map((option) => option.value))}>{children}</select></label>;
}
export function EnumField<T extends number>({ label, value, values, onChange, group }: { label: string; value: T; values: Record<string, T>; onChange: (value: T) => void; group: string }) {
  const { t } = useTranslation();
  return <ChoiceField label={label} value={String(value)} onChange={([value]) => {
    const parsed = Object.values(values).find((candidate) => candidate === Number(value));
    if (parsed !== undefined) onChange(parsed);
  }}>{Object.entries(values).map(([name, value]) => <option key={value} value={value}>{t(`reports-${group}-${name.toLowerCase()}`)}</option>)}</ChoiceField>;
}
export function ToggleField({ label, value, onChange, disabled = false }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />{label}</label>;
}
