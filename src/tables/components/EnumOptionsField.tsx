import { translate as tr } from "@/i18n";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { readEnumOptions, writeEnumOptions } from "@/tables/lib/enumLedger";

/** The options of a state column, and which of them are final. */
export function EnumOptionsField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const options = readEnumOptions(value);
  return (
    <div className="space-y-2">
      <Label htmlFor="enum-ledger-options">{tr("builder-enum-options")}</Label>
      <Input id="enum-ledger-options" value={value} onChange={(e) => onChange(e.target.value)} placeholder={tr("builder-enum-options-placeholder")} />
      {options.length > 1 && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">{tr("builder-enum-finals")}</legend>
          <p className="text-xs text-muted-foreground">{tr("builder-enum-finals-hint")}</p>
          <div className="flex flex-wrap gap-x-4">
            {/* A row starts at the first option, so that one is never final. */}
            {options.slice(1).map((option, index) => (
              <Label key={index} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={option.final}
                  onCheckedChange={(checked) => onChange(writeEnumOptions(options.map((other, position) => position === index + 1 ? { ...other, final: !!checked } : other)))} />
                {option.name}
              </Label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
