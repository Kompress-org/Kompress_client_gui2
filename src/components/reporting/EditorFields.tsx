import { createContext, useContext, useId, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const MultipleChoice = createContext<{ values: string[]; onChange: (values: string[]) => void } | null>(null);
const choiceValue = (value: string | number) => JSON.stringify(String(value));

export function TextField({ label, value, onChange, placeholder, type }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: "date" | "datetime-local" }) {
  const id = useId();
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></div>;
}
export function ChoiceField({ label, value, onChange, children, multiple = false, disabled = false, required = false, hideLabel = false, id: suppliedId, className = "", emptyLabel }: { label: ReactNode; value: string | string[]; onChange: (value: string[]) => void; children: ReactNode; multiple?: boolean; disabled?: boolean; required?: boolean; hideLabel?: boolean; id?: string; className?: string; emptyLabel?: string }) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  const { t } = useTranslation();
  const values = Array.isArray(value) ? value : [value];
  return <div className={`min-w-0 max-w-full space-y-1.5 ${className}`}>
    <Label htmlFor={id} className={hideLabel ? "sr-only" : undefined}>{label}{required && <span aria-hidden="true"> *</span>}</Label>
    {multiple ? <MultipleChoice.Provider value={{ values, onChange }}><DropdownMenu>
      <DropdownMenuTrigger asChild><Button id={id} type="button" variant="outline" disabled={disabled} className="w-full justify-between font-normal">{values.length ? t("reports-selected-count", { count: values.length }) : emptyLabel ?? t("reports-choose-value")}<ChevronDown className="text-muted-foreground" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-(--radix-dropdown-menu-trigger-width)">{children}</DropdownMenuContent>
    </DropdownMenu></MultipleChoice.Provider> : <Select value={choiceValue(values[0] ?? "")} disabled={disabled} required={required} onValueChange={(value) => onChange([value ? JSON.parse(value) as string : ""])}>
      <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>}
  </div>;
}
export function ChoiceOption({ value, children, disabled = false }: { value: string | number; children: ReactNode; disabled?: boolean }) {
  const multiple = useContext(MultipleChoice);
  const key = String(value);
  return multiple
    ? <DropdownMenuCheckboxItem disabled={disabled} checked={multiple.values.includes(key)} onSelect={(event) => event.preventDefault()} onCheckedChange={(checked) => multiple.onChange(checked ? [...multiple.values.filter((value) => value !== key), key] : multiple.values.filter((value) => value !== key))}>{children}</DropdownMenuCheckboxItem>
    : <SelectItem value={choiceValue(value)} disabled={disabled}>{children}</SelectItem>;
}
export function EnumField<T extends number>({ label, value, values, onChange, group }: { label: ReactNode; value: T; values: Record<string, T>; onChange: (value: T) => void; group: string }) {
  const { t } = useTranslation();
  return <ChoiceField label={label} value={String(value)} onChange={([value]) => {
    const parsed = Object.values(values).find((candidate) => candidate === Number(value));
    if (parsed !== undefined) onChange(parsed);
  }}>{Object.entries(values).map(([name, value]) => <ChoiceOption key={value} value={value}>{t(`reports-${group}-${name.toLowerCase()}`)}</ChoiceOption>)}</ChoiceField>;
}
export function ToggleField({ label, value, onChange, disabled = false }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return <div className="flex items-center gap-2"><Checkbox id={id} checked={value} disabled={disabled} onCheckedChange={(checked) => onChange(checked === true)} /><Label htmlFor={id}>{label}</Label></div>;
}
export function EditorSection({ title, children, defaultOpen = false, className = "", disabled = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string; disabled?: boolean }) {
  return <Collapsible defaultOpen={defaultOpen} className={className} disabled={disabled}>
    <CollapsibleTrigger asChild><Button type="button" variant="ghost" className="group h-auto w-full justify-between whitespace-normal px-0 text-left"><span>{title}</span><ChevronDown className="shrink-0 transition-transform group-data-[state=open]:rotate-180" /></Button></CollapsibleTrigger>
    <CollapsibleContent className="space-y-3 pt-3">{children}</CollapsibleContent>
  </Collapsible>;
}
