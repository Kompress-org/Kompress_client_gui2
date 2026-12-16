import { translate as tr } from "@/i18n";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import type { ProjectionLink } from "@/tables/lib/linkProjections";

type Props = {
  links: ProjectionLink[];
  value: string | null;
  onChange: (alias: string | null) => void;
  disabled: boolean;
};

export function OwnerLinkField({ links, value, onChange, disabled }: Props) {
  // Encode the choice so every valid alias, including "reference", is usable.
  return <div className="space-y-2">
    <Label htmlFor="owner-link">{tr("table-owned-by")}</Label>
    <Select disabled={disabled} value={value === null ? "reference" : `link:${value}`}
      onValueChange={(choice) => onChange(choice === "reference" ? null : choice.slice(5))}>
      <SelectTrigger id="owner-link" aria-describedby="owner-link-hint"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="reference">{tr("table-references-only")}</SelectItem>
        {links.map(({ name, target }) => (
          <SelectItem key={name} value={`link:${name}`}>{name} → {target}</SelectItem>
        ))}
        {value !== null && !links.some((link) => link.name === value) && (
          <SelectItem value={`link:${value}`} disabled>{value}</SelectItem>
        )}
      </SelectContent>
    </Select>
    <p id="owner-link-hint" className="text-sm text-muted-foreground">{tr("table-owner-hint")}</p>
  </div>;
}
