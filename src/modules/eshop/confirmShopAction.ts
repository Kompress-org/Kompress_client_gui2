import { translate as tr } from "@/i18n";
import { requestConfirm } from "@/shared/utils/confirmService";
import type { Binding, LinkedRecord, Table, Workspace } from "./api";

type ShopAction =
  | { kind: "publish"; binding: Binding; table: Table }
  | { kind: "order"; order: LinkedRecord; operation: 1 | 2 | 3 | 4 | 5 };

function sameTarget(saved: Workspace, latest: Workspace, action: ShopAction) {
  if (!latest.enabled || !latest.credential_configured || !latest.endpoint || latest.endpoint !== saved.endpoint
    || latest.instance_id !== saved.instance_id || latest.revision !== saved.revision) return false;
  if (action.kind === "order") {
    const { order } = action;
    return latest.records.some(row => row.resource === "orders" && row.shop_key === order.shop_key
      && row.shop_revision === order.shop_revision && row.table_id === order.table_id && row.row_id === order.row_id);
  }
  const { binding, table } = action;
  return latest.bindings.some(row => row.enabled && row.id === binding.id && row.table_id === table.id && row.resource === binding.resource)
    && latest.tables.some(row => row.id === table.id && row.name === table.name)
    && latest.resources.some(row => row.name === binding.resource && row.fields.some(field => field.writable));
}

export async function confirmShopAction(
  saved: Workspace, action: ShopAction, isCurrent: () => boolean, reload: () => Promise<Workspace>,
) {
  const label = action.kind === "publish" ? tr("eshop-publish") : tr(`eshop-order-${action.operation}`);
  const cancelOrder = action.kind === "order" && action.operation === 4;
  const description = action.kind === "publish"
    ? tr("eshop-publish-scope", { table: action.table.name, resource: action.binding.resource, endpoint: saved.endpoint })
    : tr(action.operation === 5 ? "eshop-carrier-scope" : "eshop-order-scope", {
      order: [action.order.label, `#${action.order.shop_key}`].filter(Boolean).join(" · "), endpoint: saved.endpoint,
    });
  if (!await requestConfirm({
    title: label, description, confirmLabel: label, destructive: cancelOrder,
    cancelLabel: cancelOrder ? tr("eshop-keep-order") : undefined, tone: cancelOrder ? "danger" : "warning",
  }) || !isCurrent()) return false;

  // Publish and order commands use the server's saved connection, never the editable URL.
  const latest = await reload();
  if (!isCurrent()) return false;
  if (!sameTarget(saved, latest, action)) throw new Error(tr("eshop-target-changed"));
  return true;
}
