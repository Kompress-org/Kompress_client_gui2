import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { workspaceSharedProfile, type ProfileTree } from "@/workspace/workspaceCache";
import { einvoicingApi } from "../api";

export type InvoiceTables = { profile: string; main: string[]; lists: string[] };

export function invoiceTableRole(tables: InvoiceTables, profile: string, name: string): "main" | "list" | undefined {
  if (profile !== tables.profile) return;
  if (tables.main.includes(name)) return "main";
  if (tables.lists.includes(name)) return "list";
}

/** The shared tables of the invoices. A year can attach its own text template to a main one and repeat the lists. */
export async function invoiceTables(tree: ProfileTree): Promise<InvoiceTables> {
  const profile = workspaceSharedProfile(tree);
  if (!profile || !enabledModulesInTree(tree, profile).includes("einvoicing")) return { profile, main: [], lists: [] };
  const channels = await einvoicingApi.einvoicingChannels(profile);
  const mappings = new Set(channels.flatMap(({ mapping, layouts }) => [mapping, ...layouts.map(layout => layout.mapping)]));
  const details = await Promise.all([...mappings].map(name => einvoicingApi.xmlMapping(profile, name).catch(unlessForbidden)));
  const readable = details.flatMap(mapping => mapping ? [mapping] : []);
  return {
    profile,
    main: readable.map(mapping => mapping.table_name),
    lists: readable.flatMap(mapping => mapping.nodes.map(node => node.repeat_table).filter(Boolean)),
  };
}

// Who may not read the invoices can not attach a template to them either.
function unlessForbidden(cause: unknown) {
  if (grpcErrorCode(cause) !== ConnectionErrorCode.PermissionDenied) throw cause;
}
