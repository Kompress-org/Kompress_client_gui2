import { translate as tr } from "@/i18n";
import { requestConfirm } from "@/lib/confirmService";
import { formatTemporal } from "@/lib/temporal";
import { inventoryLocationKey, InventoryAccountingState, InventoryLocationKind, type InventoryEntry, type InventoryLocation, type InventoryPool, type InventoryAmounts, type InventoryPreview } from "@/lib/inventory";

function amount(value: InventoryAmounts | null) {
  return value ? `${value.carrying} ${value.currency}` : "—";
}

function location(value: InventoryLocation, pool: InventoryPool | null) {
  if (value.kind === InventoryLocationKind.Unlocated) return tr("inventory-unlocated");
  const target = pool?.locations.find(target => inventoryLocationKey(target.location) === inventoryLocationKey(value));
  return value.record ? `${target?.table_name ?? tr("inventory-location")} #${value.record.row_id}` : `#${value.dispatch_event_id}`;
}

function entry(value: InventoryEntry | null) {
  if (!value) return "—";
  const quantities = value.portions.length ? value.portions.map(portion => `${portion.quantity} / ${portion.amount} ${portion.currency}`).join(", ") : value.quantity;
  return `${quantities} · ${formatTemporal(value.effective.value)}`;
}

export function reviewInventoryDocument(preview: InventoryPreview): Promise<boolean> {
  return requestConfirm({
    title: tr("inventory-document-review"),
    description: tr("inventory-document-review-help"),
    confirmLabel: tr("inventory-document-save"),
    children: <div className="max-h-[60vh] space-y-4 overflow-y-auto text-sm">
      {preview.pools.map(pool => <section key={pool.pool_id} className="space-y-2 rounded border p-3">
        <p className="font-medium">{pool.pool ? `${pool.pool.item_table_name} #${pool.pool.item.row_id}` : `${tr("inventory-item")} #${pool.pool_id}`}</p>
        <p>{tr("inventory-remaining")}: {amount(pool.before)} → {amount(pool.after)}</p>
        {pool.physical_before.map(stock => {
          const after = pool.physical_after.find(value => inventoryLocationKey(value.location) === inventoryLocationKey(stock.location));
          return <p key={inventoryLocationKey(stock.location)}>{location(stock.location, pool.pool)}: {stock.quantity} → {after?.quantity ?? "0"} {pool.pool?.unit}</p>;
        })}
        {pool.physical_after.filter(stock => !pool.physical_before.some(value => inventoryLocationKey(value.location) === inventoryLocationKey(stock.location))).map(stock =>
          <p key={inventoryLocationKey(stock.location)}>{location(stock.location, pool.pool)}: 0 → {stock.quantity} {pool.pool?.unit}</p>)}
        {pool.corrections.map(correction => <div key={correction.event_id}>
          <p>{tr("inventory-before")}: {entry(correction.before)}</p>
          <p>{tr("inventory-after")}: {entry(correction.after)}</p>
        </div>)}
        {pool.movements.map(movement => <div key={movement.event_id}>
          <p>{movement.evidence?.line ? `${movement.evidence.line.table.name} #${movement.evidence.line.row_id}` : `#${movement.event_id}`}: {amount(movement.before)} → {amount(movement.after)}</p>
          {movement.allocations_changed && <p>{tr("inventory-allocation-changed")}</p>}
        </div>)}
        {pool.accounting.map(effect => <p key={effect.obligation_id}>
          {tr("inventory-accounting")}: {effect.carrying_delta} {effect.currency}
          {effect.posting_date && ` · ${formatTemporal(effect.posting_date)}`}
          {effect.state === InventoryAccountingState.Pending && ` · ${tr("inventory-pending")}`}
        </p>)}
      </section>)}
    </div>,
  });
}
