import { translate as tr } from "@/i18n";
import { PricingFieldRole, type PricingBinding, type PricingSource, type PricingTable } from "@/lib/pricing";
import { PricingRulesEditor } from "@/components/pricing/PricingRulesEditor";
import { Button } from "@/components/ui/button";

const roleLabels: Record<PricingFieldRole, string> = {
  [PricingFieldRole.Item]: "pricing-role-item", [PricingFieldRole.Customer]: "pricing-role-customer", [PricingFieldRole.Quantity]: "pricing-role-quantity",
  [PricingFieldRole.Date]: "pricing-role-date", [PricingFieldRole.Price]: "pricing-role-price",
};
const roleOrder = [PricingFieldRole.Item, PricingFieldRole.Quantity, PricingFieldRole.Price, PricingFieldRole.Date, PricingFieldRole.Customer];

/** One sales table with pricing: what it prices, where the prices are, and the rules. */
export function PricingCard({ profile, binding, source, canEdit, onOpen, onSaved }: {
  profile: string; binding: PricingBinding; source: PricingSource | null; canEdit: boolean;
  onOpen: (table: PricingTable) => void; onSaved: () => void;
}) {
  const fields = roleOrder.flatMap((role) => binding.fields.filter((field) => field.role === role));
  return <section className="space-y-4 rounded-lg border p-4">
    <header>
      <h2 className="text-lg font-semibold">{binding.name}</h2>
      <p className="text-sm text-muted-foreground">{tr("pricing-card-help", { table: binding.name })}</p>
    </header>
    <div className="space-y-1">
      <h3 className="text-sm font-medium">{tr("pricing-card-fields")}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {fields.map((field) => <div key={field.role} className="contents">
          <dt className="text-muted-foreground">{tr(roleLabels[field.role])}</dt>
          <dd>{field.via_column_name ? `${field.via_column_name} → ${field.column_name}` : field.column_name}</dd>
        </div>)}
      </dl>
    </div>
    {source?.entries && <div className="space-y-1">
      <h3 className="text-sm font-medium">{tr("pricing-card-prices")}</h3>
      <p className="text-sm text-muted-foreground">{tr("pricing-publishing-help")}</p>
      <Button variant="outline" onClick={() => onOpen(source.entries!)}>{tr("pricing-edit-prices")}</Button>
    </div>}
    <div className="space-y-1">
      <h3 className="text-sm font-medium">{tr("pricing-rules-title")}</h3>
      <PricingRulesEditor profile={profile} binding={binding} disabled={!canEdit} onSaved={onSaved} />
    </div>
  </section>;
}
