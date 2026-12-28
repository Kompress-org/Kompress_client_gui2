import { accountingEngine, ModuleDataAccessDecision, type ModuleConfiguration, type ModuleDataAccessRequest, type ModuleDataAccessUpdate } from "./modules";

export function moduleChanges(config: ModuleConfiguration, selected: string[], currency: string, access?: ModuleDataAccessRequest) {
  const enabled = selected.filter((id) => !config.selected_modules.includes(id));
  const disabled = config.selected_modules.filter((id) => !selected.includes(id));
  const before = accountingEngine(config);
  const after = accountingEngine({ ...config, effective_modules: selected });
  const lockedCurrency = config.scope.kind === "profile" && !config.accounting_currency ? currency.trim().toUpperCase() : "";
  const lostAccess = config.data_access_requests.filter((request) => request.granted && request !== access
    && (disabled.includes(request.requesting_module) || disabled.includes(request.data_export.id.providing_module)));
  const updates: ModuleDataAccessUpdate[] = access ? [{
    requesting_module: access.requesting_module,
    export_id: access.data_export.id,
    decision: access.granted ? ModuleDataAccessDecision.Revoke : ModuleDataAccessDecision.Allow,
  }] : [];
  return {
    enabled, disabled, before, after, lockedCurrency, lostAccess, updates,
    needsReview: !!access || before !== after || !!lockedCurrency || lostAccess.length > 0,
  };
}
