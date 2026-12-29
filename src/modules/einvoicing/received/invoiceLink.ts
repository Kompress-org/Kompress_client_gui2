import { useNavigate } from "react-router-dom";
import { canManage, permitsTable, STRUCT_PROFILE, type Permission } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { enabledModulesInTree, moduleScope, moduleScopeKey } from "@/modules/shared/modules";
import { recordsApi } from "@/records/api";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { fetchTableMetadata } from "@/records/lib/recordPrefetch";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useActionGuard } from "@/shared/utils/useActionGuard";
import { workspaceApi } from "@/workspace/api";
import { navigationHistoryStore } from "@/workspace/navigationHistory";
import { useWorkspace, type RecordBuffer } from "@/workspace/store";
import { workspaceSharedProfile, workspaceTableName, type WorkspaceSession } from "@/workspace/workspaceCache";
import { fromRecord, wayOf } from "@/workspace/way/way";
import { einvoicingApi, InboxView } from "../api";
import { emptyFilter, receivedQuery } from "./inbox";
import { invoiceRoute } from "./state";

const invoices = "received_invoices";
type Column = { name: string; link_target?: string | null };
const linksInvoice = (column: Column) => column.link_target === invoices;

/** The link was resolved in a year's tables. Only a shared table can be part of a received document. */
export async function invoiceForLink(session: WorkspaceSession | null, permissions: Permission[], catalog: string, table: string, id: string) {
  try {
    const tree = session?.profileTree.get();
    const profile = workspaceSharedProfile(tree);
    if (!session || !tree || !profile || !permitsTable(permissions, profile, "e_inbox", "read")
      || !enabledModulesInTree(tree, profile).includes("einvoicing")) return;

    // The editor already has these details. An ordinary link needs no request.
    const detail = session.profileDetails(catalog).get()?.tables?.find(candidate => candidate.name === table);
    const shared = detail?.global ?? session.tableCatalog(catalog).get()?.find(candidate => workspaceTableName(candidate) === table)?.global;
    if (shared === false) return;
    let link: Column | undefined;
    if (table !== invoices) {
      if (!shared || (detail?.columns && !detail.columns.some(linksInvoice))) return;
      const { structure } = await fetchTableMetadata(session, useWorkspace.getState().schemaRevision, profile, catalog, table);
      const columns: Column[] = structure.columns ?? structure.table_structure?.columns ?? [];
      link = columns.find(linksInvoice);
      if (!link) return;
    }

    if (canManage(permissions, STRUCT_PROFILE)) {
      const scope = moduleScope(profile);
      const configuration = await workspaceApi.getModuleConfiguration(scope);
      if (moduleScopeKey(configuration.scope) !== moduleScopeKey(scope) || !configuration.effective_modules.includes("einvoicing")) return;
    }
    let record = id;
    if (link) {
      const row = await recordsApi.getRecord(profile, table, id);
      const parent = normalizeRecordId((row.row?.data ?? row.data)?.[link.name]);
      if (!parent) return;
      record = parent;
    }
    const invoice = await recordsApi.getRecord(profile, invoices, record);
    const text = (invoice.row?.row_display_values ?? invoice.row_display_values)?.[0] ?? "";
    const inbox = { profile, year: "", channel: "", filter: { ...emptyFilter, text } };
    let before = "0";
    do {
      const page = await einvoicingApi.einvoicingReceived({ ...receivedQuery(inbox, InboxView.All, before), page_size: 200 });
      const document = page.documents.find(item => item.record_id === record);
      if (document) return invoiceRoute(document);
      before = page.next_before_id;
    } while (before && before !== "0" && session.isCurrent());
  } catch {
    // The original record link still works when the inbox is unavailable.
    return;
  }
}

export function useInvoiceLink(session: WorkspaceSession | null, buffer: RecordBuffer, active: boolean) {
  const navigate = useNavigate();
  const permissions = useAuth(state => state.permissions);
  const guard = useActionGuard(session, permissions, active, buffer.key, buffer.id, buffer.version);
  return (table: string, id: string, openRow: () => void) => guard(async current => {
    const catalog = recordSearchProfile(buffer.profile, useWorkspace.getState().selectedProfile);
    const route = await invoiceForLink(session, permissions, catalog, table, id);
    if (!current()) return;
    if (!route) return openRow();
    if (!await confirmDiscardUnsavedChanges() || !current()) return;
    navigationHistoryStore.getState().push({ profile: buffer.profile, table: buffer.table, recordId: buffer.id,
      version: buffer.version, label: buffer.label, way: wayOf(buffer) });
    navigate(route, { state: { way: fromRecord(buffer, tr("record-grid-new-row")) } });
  });
}
