export type ModuleScope = { kind: "global" } | { kind: "profile"; profile_name: string };

export const ACCOUNTING_MODULE = "accounting";
export const EXCHANGE_RATES_MODULE = "exchange_rates";

export type ModuleConfiguration = {
  scope: ModuleScope;
  available_modules: string[];
  selected_modules: string[];
  inherited_modules: string[];
  effective_modules: string[];
  accounting_currency: string;
};

export function moduleScope(profile: string): ModuleScope {
  return profile === "global" ? { kind: "global" } : { kind: "profile", profile_name: profile.trim() };
}

export function moduleScopeKey(scope: ModuleScope): string {
  return scope.kind === "global" ? "global" : `profile:${scope.profile_name}`;
}

export function validModuleScope(scope: ModuleScope): boolean {
  return scope.kind === "global" || (typeof scope.profile_name === "string" && /^[a-z][a-z0-9_]{0,62}$/.test(scope.profile_name)
    && !["global", "public", "information_schema"].includes(scope.profile_name) && !scope.profile_name.startsWith("pg_"));
}

export function parseModuleConfiguration(value: unknown): ModuleConfiguration {
  if (!value || typeof value !== "object") throw new Error("Invalid module configuration");
  const raw = value as Record<string, unknown>;
  const scope = raw.scope as ModuleScope | undefined;
  if (!scope || !["global", "profile"].includes(scope.kind) || !validModuleScope(scope)) {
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
  const inherited_modules = list("inherited_modules");
  const effective_modules = list("effective_modules");
  const union = new Set([...selected_modules, ...inherited_modules]);
  if ([...union, ...effective_modules].some((id) => !available_modules.includes(id))
    || union.size !== effective_modules.length || effective_modules.some((id) => !union.has(id))
    || (scope.kind === "global" && inherited_modules.length)) throw new Error("Inconsistent module configuration");
  if (typeof raw.accounting_currency !== "string") throw new Error("Invalid accounting currency");
  return { scope, available_modules, selected_modules, inherited_modules, effective_modules, accounting_currency: raw.accounting_currency };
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
