export type ModuleScope = { kind: "defaults" } | { kind: "profile"; profile_name: string };

export const ACCOUNTING_MODULE = "accounting";
export const EXCHANGE_RATES_MODULE = "exchange_rates";
export const FINANCIAL_REPORTS_MODULE = "financial_reports_basic";

export const ModuleDataPermission = { AccountingPeriodBalances: 1 } as const;
export type ModuleDataPermission = typeof ModuleDataPermission[keyof typeof ModuleDataPermission];

export const ModuleDataAccessDecision = { Allow: 1, Revoke: 2 } as const;
export type ModuleDataAccessDecision = typeof ModuleDataAccessDecision[keyof typeof ModuleDataAccessDecision];

export type ModuleDataAccessRequest = {
  requesting_module: string;
  providing_module: string;
  permission: ModuleDataPermission;
  granted: boolean;
};

export type ModuleDataAccessUpdate = {
  requesting_module: string;
  permission: ModuleDataPermission;
  decision: ModuleDataAccessDecision;
};

export type ModuleConfiguration = {
  scope: ModuleScope;
  available_modules: string[];
  selected_modules: string[];
  effective_modules: string[];
  accounting_currency: string;
  data_access_requests: ModuleDataAccessRequest[];
};

export function moduleScope(profile: string): ModuleScope {
  return { kind: "profile", profile_name: profile.trim() };
}

export function moduleScopeKey(scope: ModuleScope): string {
  return scope.kind === "defaults" ? "defaults" : `profile:${scope.profile_name}`;
}

export function validModuleScope(scope: ModuleScope): boolean {
  return scope.kind === "defaults" || (typeof scope.profile_name === "string" && /^[a-z][a-z0-9_]{0,62}$/.test(scope.profile_name)
    && !["public", "information_schema"].includes(scope.profile_name) && !scope.profile_name.startsWith("pg_"));
}

export function parseModuleConfiguration(value: unknown): ModuleConfiguration {
  if (!value || typeof value !== "object") throw new Error("Invalid module configuration");
  const raw = value as Record<string, unknown>;
  const scope = raw.scope as ModuleScope | undefined;
  if (!scope || !["defaults", "profile"].includes(scope.kind) || !validModuleScope(scope)) {
    throw new Error("Invalid module scope");
  }
  const list = (key: string): string[] => {
    const values = raw[key];
    if (!Array.isArray(values) || values.some((id) => typeof id !== "string" || !/^[a-z][a-z0-9_]*$/.test(id))
      || new Set(values).size !== values.length) throw new Error(`Invalid ${key}`);
    return [...values];
  };
  const available_modules = list("available_modules");
  const selected_modules = list("selected_modules");
  const effective_modules = list("effective_modules");
  const union = new Set(selected_modules);
  if ([...union, ...effective_modules].some((id) => !available_modules.includes(id))
    || union.size !== effective_modules.length || effective_modules.some((id) => !union.has(id))) throw new Error("Inconsistent module configuration");
  if (typeof raw.accounting_currency !== "string") throw new Error("Invalid accounting currency");
  if (!Array.isArray(raw.data_access_requests)) throw new Error("Missing module data access requests");
  const seen = new Set<string>();
  const data_access_requests = raw.data_access_requests.map((value: unknown): ModuleDataAccessRequest => {
    if (!value || typeof value !== "object") throw new Error("Invalid module data access request");
    const request = value as Record<string, unknown>;
    if (typeof request.requesting_module !== "string" || !available_modules.includes(request.requesting_module)
      || request.providing_module !== ACCOUNTING_MODULE || !available_modules.includes(request.providing_module)
      || request.permission !== ModuleDataPermission.AccountingPeriodBalances || typeof request.granted !== "boolean") {
      throw new Error("Invalid module data access request");
    }
    const key = `${request.requesting_module}:${request.permission}`;
    if (seen.has(key) || (request.granted && (scope.kind !== "profile"
      || !selected_modules.includes(request.requesting_module) || !selected_modules.includes(request.providing_module)))) {
      throw new Error("Inconsistent module data access request");
    }
    seen.add(key);
    return { requesting_module: request.requesting_module, providing_module: request.providing_module,
      permission: request.permission, granted: request.granted };
  });
  return { scope, available_modules, selected_modules, effective_modules, accounting_currency: raw.accounting_currency, data_access_requests };
}

export function sameModuleSelection(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id) => right.includes(id));
}

const ACCOUNTING_FIELD_TYPES = new Set([
  "account", "accounting", "accounting_transfer", "account_group", "account_balance_side", "account_statement_class",
  "account_currency", "account_revaluation_mode", "account_revaluation_adjustment", "account_revaluation_gain", "account_revaluation_loss",
  "account_revaluation_policy", "account_revaluation_source", "account_revaluation_period",
]);

export function fieldTypeModule(fieldType: string): string | null {
  return ACCOUNTING_FIELD_TYPES.has(fieldType.trim().toLowerCase()) ? ACCOUNTING_MODULE : null;
}

export function moduleAllowsFieldType(configuration: ModuleConfiguration | null, fieldType: string): boolean {
  const required = fieldTypeModule(fieldType);
  if (!configuration) return true;
  const normalized = fieldType.trim().toLowerCase();
  const needsConversion = normalized === "account_currency" || normalized.startsWith("account_revaluation_");
  return (!required || configuration.effective_modules.includes(required))
    && (!needsConversion || configuration.effective_modules.includes(EXCHANGE_RATES_MODULE));
}
