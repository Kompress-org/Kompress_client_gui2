export { COMPANY_DIRECTORY_MODULE } from "./forms/companies";
import { translate as uiMessage } from "../i18n";
export type ModuleScope = { kind: "defaults" } | { kind: "profile"; profile_name: string };

export const COMPANIES_MODULE = "companies";
export const COMPANIES_SK_MODULE = "companies_sk";
export const COMPANIES_CZ_MODULE = "companies_cz";
export const ACCOUNTING_MODULE = "accounting";
export const EXCHANGE_RATES_MODULE = "exchange_rates";
export const BANK_RECONCILIATION_MODULE = "bank_reconciliation";
export const PRICING_MODULE = "pricing";
export const POSTING_TEMPLATES_MODULE = "posting_templates";
export const INVENTORY_VALUATION_MODULE = "inventory_valuation";
export const FINANCIAL_REPORTS_MODULE = "financial_reports_basic";

export type ModuleDataExportId = {
  providing_module: string;
  name: string;
  version: number;
};

export type ModuleDataExport = {
  id: ModuleDataExportId;
  description: string;
  translations: Record<string, string>;
};

export const ModuleDataAccessDecision = { Allow: 1, Revoke: 2 } as const;
export type ModuleDataAccessDecision = typeof ModuleDataAccessDecision[keyof typeof ModuleDataAccessDecision];

export type ModuleDataAccessRequest = {
  requesting_module: string;
  data_export: ModuleDataExport;
  granted: boolean;
};

export type ModuleDataAccessUpdate = {
  requesting_module: string;
  export_id: ModuleDataExportId;
  decision: ModuleDataAccessDecision;
};

export const ModuleRole = { AccountingEngine: 1, YearCarry: 2 } as const;
export type ModuleRole = typeof ModuleRole[keyof typeof ModuleRole];
export type ModuleFieldType = { name: string; required_modules: string[] };
export type ModuleColumnRole = { module_id: string; name: string };
export type ModuleDescriptor = { id: string; exclusive_roles: ModuleRole[]; field_types: ModuleFieldType[];
  column_roles: Array<{ name: string; field_type: string }> };

export type ModuleConfiguration = {
  modules: ModuleDescriptor[];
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
      || new Set(values).size !== values.length) throw new Error(uiMessage("ui-final-90961c9deea7"));
    return [...values];
  };
  const available_modules = list("available_modules");
  if (!Array.isArray(raw.modules)) throw new Error("Missing module descriptors");
  const modules: ModuleDescriptor[] = raw.modules.map((module: any) => {
    if (!module || !available_modules.includes(module.id) || !Array.isArray(module.exclusive_roles)
      || module.exclusive_roles.some((role: unknown) => role !== ModuleRole.AccountingEngine && role !== ModuleRole.YearCarry)
      || new Set(module.exclusive_roles).size !== module.exclusive_roles.length
      || !Array.isArray(module.field_types) || module.field_types.some((type: any) => !type
        || typeof type.name !== "string" || !/^[a-z][a-z0-9_]*$/.test(type.name)
        || !Array.isArray(type.required_modules) || type.required_modules.some((id: unknown) => typeof id !== "string" || !available_modules.includes(id))
        || new Set(type.required_modules).size !== type.required_modules.length)
      || new Set(module.field_types.map((type: ModuleFieldType) => type.name)).size !== module.field_types.length
      || !Array.isArray(module.column_roles) || module.column_roles.some((role: any) => !role || typeof role.name !== "string"
        || !/^[a-z][a-z0-9_]*$/.test(role.name) || !module.field_types.some((type: ModuleFieldType) => type.name === role.field_type))
      || new Set(module.column_roles.map((role: any) => role.name)).size !== module.column_roles.length) {
      throw new Error("Invalid module descriptor");
    }
    return { id: module.id, exclusive_roles: [...module.exclusive_roles],
      column_roles: module.column_roles.map((role: { name: string; field_type: string }) => ({ ...role })),
      field_types: module.field_types.map((type: ModuleFieldType) => ({ name: type.name, required_modules: [...type.required_modules] })) };
  });
  if (modules.length !== available_modules.length || new Set(modules.map((module) => module.id)).size !== modules.length) {
    throw new Error("Incomplete module descriptors");
  }
  const selected_modules = list("selected_modules");
  const effective_modules = list("effective_modules");
  const roles = modules.filter((module) => selected_modules.includes(module.id)).flatMap((module) => module.exclusive_roles);
  if (new Set(roles).size !== roles.length) throw new Error("Conflicting module providers");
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
      || typeof request.granted !== "boolean") {
      throw new Error("Invalid module data access request");
    }
    const data_export = parseModuleDataExport(request.data_export, available_modules);
    const key = `${request.requesting_module}:${moduleDataExportKey(data_export.id)}`;
    if (data_export.id.providing_module === request.requesting_module || seen.has(key) || (request.granted && (scope.kind !== "profile"
      || !selected_modules.includes(request.requesting_module) || !selected_modules.includes(data_export.id.providing_module)))) {
      throw new Error("Inconsistent module data access request");
    }
    seen.add(key);
    return { requesting_module: request.requesting_module, data_export, granted: request.granted };
  });
  return { scope, modules, available_modules, selected_modules, effective_modules, accounting_currency: raw.accounting_currency, data_access_requests };
}

function parseModuleDataExport(value: unknown, modules: readonly string[]): ModuleDataExport {
  if (!value || typeof value !== "object") throw new Error("Missing module data export");
  const raw = value as Record<string, unknown>;
  if (!raw.id || typeof raw.id !== "object") throw new Error("Missing module data export identity");
  const id = raw.id as Record<string, unknown>;
  if (typeof id.providing_module !== "string" || !modules.includes(id.providing_module)
    || typeof id.name !== "string" || !/^[a-z][a-z0-9_]{0,127}$/.test(id.name)
    || typeof id.version !== "number" || !Number.isInteger(id.version) || id.version <= 0 || id.version > 0xffffffff
    || typeof raw.description !== "string" || !raw.description.trim()
    || !raw.translations || typeof raw.translations !== "object" || Array.isArray(raw.translations)) {
    throw new Error("Invalid module data export");
  }
  const translations = Object.entries(raw.translations);
  if (translations.some(([language, text]) => !/^[A-Za-z0-9-]+$/.test(language) || typeof text !== "string" || !text.trim())) {
    throw new Error("Invalid module data export translation");
  }
  return { id: { providing_module: id.providing_module, name: id.name, version: id.version },
    description: raw.description, translations: Object.fromEntries(translations) as Record<string, string> };
}

export function enabledModulesInTree(tree: { enabled_modules?: Record<string, { module_ids: string[] }> }, profile: string): string[] {
  const enabled = tree.enabled_modules;
  return enabled && Object.hasOwn(enabled, profile) ? enabled[profile].module_ids : [];
}

export function moduleDataExportKey(id: ModuleDataExportId): string {
  return `${id.providing_module}/${id.name}@${id.version}`;
}

export function moduleDataDescription(data: ModuleDataExport, language: string): string {
  return Object.hasOwn(data.translations, language) ? data.translations[language] : data.description;
}

export function sameModuleSelection(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id) => right.includes(id));
}

export function selectModule(configuration: ModuleConfiguration, selected: readonly string[], id: string, enabled: boolean): string[] {
  const module = configuration.modules.find((module) => module.id === id);
  if (!module) throw new Error("Unknown module");
  const retained = selected.filter((candidate) => candidate !== id && (!enabled || !configuration.modules
    .find((module) => module.id === candidate)?.exclusive_roles.some((role) => module.exclusive_roles.includes(role))));
  return enabled ? [...retained, id] : retained;
}

export function accountingEngine(configuration: ModuleConfiguration): string | null {
  return configuration.modules.find((module) => module.exclusive_roles.includes(ModuleRole.AccountingEngine)
    && configuration.effective_modules.includes(module.id))?.id ?? null;
}

export function moduleAllowsFieldType(configuration: ModuleConfiguration | null, fieldType: string): boolean {
  if (!configuration) return true;
  const normalized = fieldType.trim().toLowerCase() === "from_copied" ? "from" : fieldType.trim().toLowerCase();
  const providers = configuration.modules.filter((module) => module.field_types.some((type) => type.name === normalized));
  return providers.length === 0 || providers.some((module) => configuration.effective_modules.includes(module.id)
    && module.field_types.find((type) => type.name === normalized)!.required_modules.every((id) => configuration.effective_modules.includes(id)));
}

export function carryAccountsMode(configuration: ModuleConfiguration | null): "basic" | "exact" | null {
  if (configuration?.selected_modules.includes("carry_basic")) return "basic";
  if (configuration?.selected_modules.includes("carry_exact")) return "exact";
  return null;
}
