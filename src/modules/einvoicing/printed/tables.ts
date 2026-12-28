import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { workspaceSharedProfile, type ProfileTree } from "@/workspace/workspaceCache";
import { einvoicingApi } from "../api";

/** The shared tables of the invoices, main ones and lists. A year can attach its own text template to them. */
export async function invoiceTables(tree: ProfileTree) {
  const profile = workspaceSharedProfile(tree);
  if (!profile || !enabledModulesInTree(tree, profile).includes("einvoicing")) return { profile, names: [] };
  const channels = await einvoicingApi.einvoicingChannels(profile);
  const mappings = new Set(channels.flatMap(({ mapping, layouts }) => [mapping, ...layouts.map(layout => layout.mapping)]));
  const details = await Promise.all([...mappings].map(name => einvoicingApi.xmlMapping(profile, name).catch(unlessForbidden)));
  return { profile, names: details.flatMap(mapping => mapping
    ? [mapping.table_name, ...mapping.nodes.map(node => node.repeat_table).filter(Boolean)] : []) };
}

// Who may not read the invoices can not attach a template to them either.
function unlessForbidden(cause: unknown) {
  if (grpcErrorCode(cause) !== ConnectionErrorCode.PermissionDenied) throw cause;
}
