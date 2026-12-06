import { translate as tr } from "@/i18n";
import { PricingFieldRole, type PricingBinding, type PricingSource, type PricingTable } from "@/modules/pricing/lib/pricing";
import { PricingRulesEditor } from "@/modules/pricing/components/PricingRulesEditor";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";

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
  return <section className="space-y-4 rounded-lg border p-4 max-sm:p-3">
    <header>
      <h2 className="flex items-center gap-1.5 text-lg font-semibold">{binding.name}<Hint id="pricing-card-help" args={{ table: binding.name }} /></h2>
    </header>
    <div className="space-y-1">
      <h3 className="text-sm font-medium">{tr("pricing-card-fields")}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:gap-x-3">
        {fields.map((field) => <div key={field.role} className="contents">
          <dt className="text-muted-foreground">{tr(roleLabels[field.role])}</dt>
          <dd className="max-sm:break-words">{field.via_column_name ? `${field.via_column_name} → ${field.column_name}` : field.column_name}</dd>
        </div>)}
      </dl>
    </div>
    {source?.entries && <div className="space-y-1">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">{tr("pricing-card-prices")}<Hint id="pricing-publishing-help" /></h3>
      <Button variant="outline" onClick={() => onOpen(source.entries!)}>{tr("pricing-edit-prices")}</Button>
    </div>}
    <div className="space-y-1">
      <h3 className="text-sm font-medium">{tr("pricing-rules-title")}</h3>
      <PricingRulesEditor profile={profile} binding={binding} disabled={!canEdit} onSaved={onSaved} />
    </div>
  </section>;
}
