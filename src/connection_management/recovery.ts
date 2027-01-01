const readCommands = new Set([
  "get_authorization", "list_profiles", "get_profile_tree", "get_profile_details",
  "get_table_catalog", "get_table_structure", "get_table_column_info", "follow_currency_source", "get_table_definition", "get_module_configuration",
  "get_last_record", "get_record", "get_record_for_navigation", "get_adjacent_record",
  "get_filtered_record", "get_record_count", "get_record_at_position",
  "list_record_versions", "read_named_version", "read_document_sources", "get_record_version_policy",
  "list_company_updates", "preview_company_update", "resolve_record_navigation_number",
  "count_child_records", "search", "search_table", "search_table_by_column",
  "get_carry_rules", "get_record_navigation", "get_column_history", "list_column_types",
  "get_table_scripts", "get_table_interactions", "get_table_validation", "list_validation_rules", "list_validation_sets",
  "list_roles", "list_users", "list_grants", "security_settings", "totp_status", "device_sessions",
  "get_server_health", "get_backup_operation", "list_server_databases", "list_server_database_dumps",
  "list_internal_errors", "get_internal_error", "get_import_progress", "get_current_import_progress",
  "get_pricing_setup", "get_pricing_catalog", "get_pricing_history", "sales_setup",
  "inventory_workspace", "inventory_get_operation", "inventory_position",
  "bank_workspace", "bank_statement", "bank_source_file", "bank_suggest_matches",
  "single_entry_get_workspace", "single_entry_get_statements", "single_entry_get_table_workflow",
  "single_entry_get_book_summary", "single_entry_get_closing_checklist",
  "search_journals", "search_journals_page", "get_journal", "get_accounting_period",
  "get_accounting_status", "get_profile_approval", "get_trial_balance", "list_accounting_periods",
  "dates_outside_accounting_period",
  "list_unbalanced_journals", "list_period_balances", "list_carry_forward",
  "get_financial_report", "list_financial_reports", "get_catalog", "list_report_assets",
  "get_report_asset", "list_report_versions", "get_report_personal_views", "execute_report_dataset",
  "list_documents", "list_enabled_document_templates", "list_document_templates",
  "get_document", "get_document_revision", "get_document_template", "get_document_output",
  "get_profile_rate_settings", "get_ecb_status", "list_rate_sources", "list_evidence",
  "connect_list", "connect_sources", "connect_preview", "connect_button",
  "xml_list_mappings", "xml_list_imports", "xml_get_import", "xml_export",
  "einvoicing_list_formats", "einvoicing_list_channels", "einvoicing_list_deliveries", "einvoicing_list_prepared", "einvoicing_list_printed",
  "einvoicing_list_record_invoices", "einvoicing_render_document",
  "einvoicing_list_presets", "einvoicing_list_providers", "einvoicing_list_received", "einvoicing_get_received", "einvoicing_get_answers", "einvoicing_get_checklist",
  "einvoicing_get_local_validator_settings",
  "einvoicing_get_delivery_evidence", "einvoicing_preview_outgoing", "einvoicing_list_issued", "einvoicing_get_issued",
  "legal_archive_get", "legal_archive_list", "eshop_get_workspace",
  // Native recovery keeps live credentials only while a renewal has not been sent.
  "recover_session", "restore_session",
]);

export function isReadCommand(command: string): boolean {
  return readCommands.has(command);
}

export const ConnectionErrorCode = { InvalidArgument: 3, DeadlineExceeded: 4, NotFound: 5, PermissionDenied: 7, FailedPrecondition: 9, Aborted: 10, Unavailable: 14, Unauthenticated: 16 } as const;
export type ConnectionErrorCode = typeof ConnectionErrorCode[keyof typeof ConnectionErrorCode];

export function grpcErrorCode(error: unknown): ConnectionErrorCode | null {
  let value = error;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== "grpc") return null;
  switch (record.code) {
    case ConnectionErrorCode.Aborted:
    case ConnectionErrorCode.DeadlineExceeded:
    case ConnectionErrorCode.FailedPrecondition:
    case ConnectionErrorCode.InvalidArgument:
    case ConnectionErrorCode.NotFound:
    case ConnectionErrorCode.PermissionDenied:
    case ConnectionErrorCode.Unavailable:
    case ConnectionErrorCode.Unauthenticated:
      return record.code;
    default:
      return null;
  }
}

let waitingRequests = 0;
const listeners = new Set<() => void>();
export function isConnectionRecovering(): boolean { return waitingRequests > 0; }
export function subscribeConnectionRecovery(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function reportWaiting(waiting: boolean) {
  const previous = isConnectionRecovering();
  waitingRequests += waiting ? 1 : -1;
  if (previous !== isConnectionRecovering()) for (const listener of listeners) listener();
}

// Reads carry no client deadline, so a timeout means the server gave up on the query and
// repeating it cannot help. Session calls do carry one, which is how a silent network shows up.
const sessionCommands = new Set(["recover_session", "restore_session"]);
function retriesAfter(command: string, code: ConnectionErrorCode | null) {
  if (!isReadCommand(command)) return false;
  return code === ConnectionErrorCode.Unavailable || (code === ConnectionErrorCode.DeadlineExceeded && sessionCommands.has(command));
}

export async function retryReadCommand<T>(command: string, execute: () => Promise<T>, options: {
  checkCurrent: () => void;
  hold?: { active: () => boolean; wait: () => Promise<void> };
  wait?: (milliseconds: number) => Promise<void>;
  reportWaiting?: (waiting: boolean) => void;
}): Promise<T> {
  const wait = options.wait ?? ((milliseconds) => new Promise<void>(resolve => setTimeout(resolve, milliseconds)));
  const report = options.reportWaiting ?? reportWaiting;
  let waiting = false;
  let delay = 1_000;
  try {
    while (true) {
      options.checkCurrent();
      if (options.hold?.active()) {
        await options.hold.wait();
        options.checkCurrent();
      }
      try {
        const result = await execute();
        options.checkCurrent();
        return result;
      } catch (error) {
        options.checkCurrent();
        if (options.hold?.active()) continue;
        if (!retriesAfter(command, grpcErrorCode(error))) throw error;
        if (!waiting) { waiting = true; report(true); }
        await wait(delay);
        delay = Math.min(delay * 2, 5_000);
      }
    }
  } finally {
    if (waiting) report(false);
  }
}

export const OUTAGE_LOCK_AFTER_MS = 60_000;
const OUTAGE_PROBE_EVERY_MS = 5_000;
export type ConnectionLock = "none" | "waiting" | "sign-in";

export function createOutageMonitor(options: {
  /** Resolves true when the session is usable, false when it is gone; rejects while unreachable. */
  probe: () => Promise<boolean>;
  isActive: () => boolean;
  now?: () => number;
  wait?: (milliseconds: number) => Promise<void>;
}) {
  const now = options.now ?? Date.now;
  const wait = options.wait ?? ((milliseconds) => new Promise<void>(resolve => setTimeout(resolve, milliseconds)));
  const listeners = new Set<() => void>();
  let holders: Array<() => void> = [];
  let lock: ConnectionLock = "none";
  let since: number | null = null;
  let run = 0;

  function setLock(next: ConnectionLock) {
    if (next === lock) return;
    lock = next;
    for (const listener of listeners) listener();
  }
  function restore() {
    run += 1;
    since = null;
    setLock("none");
    const released = holders;
    holders = [];
    for (const release of released) release();
  }
  function requireSignIn() {
    run += 1;
    since ??= now();
    setLock("sign-in");
  }
  async function watch(current: number) {
    while (current === run) {
      await wait(OUTAGE_PROBE_EVERY_MS);
      if (current !== run) return;
      if (!options.isActive()) { restore(); return; }
      try {
        const usable = await options.probe();
        if (current !== run) return;
        if (usable) restore();
        else requireSignIn();
      } catch {
        if (current === run && since !== null && now() - since >= OUTAGE_LOCK_AFTER_MS) setLock("waiting");
      }
    }
  }

  return {
    report() {
      if (since !== null || !options.isActive()) return;
      since = now();
      void watch(++run);
    },
    restore,
    requireSignIn,
    active: () => since !== null,
    lock: () => lock,
    signInRequired: () => lock === "sign-in",
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Reads wait here while the session is gone, so they resume instead of failing behind the sign-in. */
    async holdWhileSigningIn() {
      while (lock === "sign-in") await new Promise<void>(resolve => { holders.push(resolve); });
    },
  };
}
