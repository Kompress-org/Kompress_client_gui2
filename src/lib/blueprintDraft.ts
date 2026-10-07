export type TableCreationDraft = {
  tableName: string;
  global: boolean;
  columns: Array<{
    name: string;
    field_type: string;
    linked_value: { link_column: string; source_column: string } | null;
    indexed: boolean;
    quantity_ledger: boolean;
    required: boolean;
    rounded: boolean;
    currency: string;
    compound: boolean;
  }>;
  generatedAliases: Record<string, string>;
  generatedIndexes: string[];
  rowDisplayColumns: string[];
};

export type BlueprintCreatedTable = { name: string; profile: string; global: boolean };

export type BlueprintSource = {
  blueprint: any;
  target: string;
  returnTo: string;
  created?: Record<number, BlueprintCreatedTable>;
};

export function blueprintDocuments(blueprint: any) {
  const contracts = [blueprint.profile?.documents_typst, blueprint.profile?.documents_text].filter((value) => value != null);
  return {
    templates: contracts.flatMap((contract) => contract.templates ?? []),
    enabled_templates: contracts.flatMap((contract) => contract.enabled_templates ?? []),
    invoice_bindings: contracts.flatMap((contract) => contract.invoice_bindings ?? []),
  };
}

export function parseBlueprintDraft(json: string): any {
  const draft = JSON.parse(json);
  if (draft?.format === "komp-ac-profile-blueprint" && ![1, 2, 3, 4].includes(draft.version)) {
    throw new Error("blueprint-unsupported-version", { cause: { version: draft.version, supported: 4 } });
  }
  if (draft?.format === "komp-ac-profile-blueprint" && [1, 2].includes(draft.version)) {
    if (draft.version === 1) migrateVersionOne(draft);
    if (!("reports" in draft)) draft.reports = [];
    draft.version = 3;
  }
  if (draft?.format === "komp-ac-profile-blueprint" && draft.version === 3) {
    migrateAccountingTransfer(draft);
    draft.version = 4;
  }
  for (const contract of [draft?.profile?.documents_typst, draft?.profile?.documents_text]) {
    if (!Array.isArray(contract?.invoice_bindings)) continue;
    for (const binding of contract.invoice_bindings) {
      if (!binding || typeof binding !== "object") continue;
      if ("accounting_role" in binding) {
        if ("module_role" in binding) throw new Error("blueprint-migration-conflict", { cause: "invoice_bindings.accounting_role / module_role" });
        binding.module_role = binding.accounting_role;
        delete binding.accounting_role;
      }
      if (binding.module_role != null) {
        if (["name", "tax_point_date", "account", "debit", "credit"].includes(binding.module_role)) binding.module_role = `accounting:${binding.module_role}`;
        if (typeof binding.module_role !== "string" || !/^[a-z][a-z0-9_]*:[a-z][a-z0-9_]*$/.test(binding.module_role)) {
          throw new Error("blueprint-migration-conflict", { cause: "invoice_bindings.module_role" });
        }
      }
    }
  }
  const documents = blueprintDocuments(draft ?? {});
  if (draft?.format !== "komp-ac-profile-blueprint" || draft.version !== 4
    || !draft.profile || !Array.isArray(draft.tables)
    || !Array.isArray(draft.reports) || draft.reports.some((report: any) => !report || typeof report.id !== "string" || !report.definition)
    || !Array.isArray(draft.modules) || !Array.isArray(draft.module_tables)
    || [draft.profile?.documents_typst, draft.profile?.documents_text].some((contract) => contract != null
      && (!Array.isArray(contract.templates) || !Array.isArray(contract.enabled_templates) || !Array.isArray(contract.invoice_bindings)))
    || (documents.templates !== undefined && (!Array.isArray(documents.templates) || documents.templates.some((template: any) => !template
      || [template.name, template.input_table_name, template.source_code, template.renderer_version].some((value) => typeof value !== "string"))))
    || documents.enabled_templates.some((template: any) => !template || [template.template_name, template.root_table, template.input_table_name].some((value) => typeof value !== "string"))
    || documents.invoice_bindings.some((binding: any) => !binding || [binding.template_name, binding.field_path, binding.table, binding.column].some((value) => typeof value !== "string")
      || [binding.source_table, binding.source_column].some((value) => value != null && typeof value !== "string"))
    || draft.tables.some((table: any) => !table || typeof table.name !== "string" || typeof table.global !== "boolean"
      || !Array.isArray(table.columns) || !Array.isArray(table.columns_json)
      || table.columns.length !== table.columns_json.length
      || !Array.isArray(table.indexes_json) || !Array.isArray(table.row_display_columns)
      || [...table.indexes_json, ...table.row_display_columns].some((name) => typeof name !== "string")
      || !Array.isArray(table.links) || !Array.isArray(table.scripts) || !Array.isArray(table.projections)
      || table.scripts.some((script: any) => !script || typeof script.target_column !== "string" || typeof script.script !== "string")
      || (table.validations !== undefined && (!Array.isArray(table.validations) || table.validations.some((validation: any) => !validation || typeof validation.data_key !== "string")))
      || table.links.some((link: any) => !link || typeof link.physical_column !== "string" || typeof link.target_table !== "string" || typeof link.target_global !== "boolean")
      || table.projections.some((projection: any) => !projection || [projection.output_physical_column, projection.link_physical_column, projection.source_physical_column].some((name) => typeof name !== "string"))
      || table.columns.some((column: any, index: number) => !column
        || typeof column.physical_name !== "string" || typeof column.display_name !== "string" || typeof column.field_type !== "string"
        || table.columns_json[index]?.name !== column.display_name))) {
    throw new Error("blueprint-invalid-draft");
  }
  return draft;
}

/** Plain type of a removed ACCOUNTING_TRANSFER connector, matching the server. */
function plainTransferType(fieldType: unknown): string | null {
  if (typeof fieldType !== "string") return null;
  const type = fieldType.toLowerCase();
  if (!type.startsWith("accounting_transfer_")) return null;
  return type.endsWith("_period") ? "bigint" : type.endsWith("_number") ? "numeric" : "text";
}

/** Version 4 removed ACCOUNTING_TRANSFER; its connectors become plain columns with their contents. */
function migrateAccountingTransfer(draft: any) {
  for (const table of Array.isArray(draft.tables) ? draft.tables : []) {
    if (!table || typeof table !== "object") continue;
    delete table.accounting_transfer;
    for (const column of [...(Array.isArray(table.columns) ? table.columns : []), ...(Array.isArray(table.columns_json) ? table.columns_json : [])]) {
      const plain = plainTransferType(column?.field_type);
      if (plain) column.field_type = plain;
    }
    for (const script of Array.isArray(table.scripts) ? table.scripts : []) {
      const plain = plainTransferType(script?.target_column_type);
      if (plain) script.target_column_type = plain;
    }
  }
}

function migrateVersionOne(draft: any) {
  const invalid = (detail: string): never => { throw new Error("blueprint-migration-conflict", { cause: detail }); };
  if (!draft.profile || typeof draft.profile !== "object" || Array.isArray(draft.profile)) invalid("profile");
  const documentFields = ["templates", "enabled_templates", "invoice_bindings"];
  if (documentFields.some((key) => key in draft)) {
    if ("documents_typst" in draft.profile) invalid("profile.documents_typst / templates");
    for (const key of documentFields) if (!Array.isArray(draft[key])) invalid(key);
    const templates = draft.templates.map((template: any) => {
      if (!template || typeof template !== "object" || Array.isArray(template)) return invalid("templates");
      const migrated = { ...template };
      if ("compiler_version" in migrated) {
        if ("renderer_version" in migrated && migrated.renderer_version !== migrated.compiler_version) invalid("templates.compiler_version / renderer_version");
        migrated.renderer_version = migrated.compiler_version;
        delete migrated.compiler_version;
      }
      return migrated;
    });
    const invoice_bindings = draft.invoice_bindings.map((binding: any) => {
      if (!binding || typeof binding !== "object" || Array.isArray(binding)) return invalid("invoice_bindings");
      return "source_global" in binding ? binding : { ...binding, source_global: false };
    });
    draft.profile.documents_typst = { templates, enabled_templates: draft.enabled_templates, invoice_bindings };
    for (const key of documentFields) delete draft[key];
  }
  if (!("modules" in draft)) {
    draft.modules = [];
    if ("accounting_currency" in draft.profile) draft.modules.push("accounting");
    if (["enabled_rate_sources", "foreign_currency_sources", "foreign_currency_defaults"].some((key) => key in draft.profile)) draft.modules.push("exchange_rates");
    for (const module of ["documents_typst", "documents_text"]) if (module in draft.profile) draft.modules.push(module);
  }
  if (!("module_tables" in draft)) draft.module_tables = [];
}

export function blueprintTableDependencies(table: any, available: BlueprintCreatedTable[] = []): string[] {
  return [...new Set<string>(table.links
    .filter((link: any) => !(link.target_table.toLowerCase() === table.name.toLowerCase() && link.target_global === table.global)
      && !(table.accounting && link.physical_column === table.accounting.account)
      && !available.some((existing) => existing.global === link.target_global && existing.name.toLowerCase() === link.target_table.toLowerCase()))
    .map((link: any) => `${link.target_global ? "global." : ""}${link.target_table}`))];
}

export function blueprintTableStatus(source: BlueprintSource, tableIndex: number, target: string, catalog?: BlueprintCreatedTable[]) {
  const inTarget = (table: BlueprintCreatedTable) => table.global || table.profile === target;
  const available = (catalog ?? Object.values(source.created ?? {})).filter(inTarget);
  const imported = source.blueprint.tables[tableIndex];
  const recorded = source.created?.[tableIndex];
  const created = recorded && inTarget(recorded)
    ? available.find((table) => table.global === recorded.global && table.name.toLowerCase() === recorded.name.toLowerCase())
    : undefined;
  const existing = created ?? available.find((table) => table.global === imported.global && table.name.toLowerCase() === imported.name.toLowerCase());
  return { existing, dependencies: blueprintTableDependencies(imported, available) };
}

export function blueprintTableDraft(blueprint: any, tableIndex: number, typeMeta: Record<string, any>): TableCreationDraft {
  const table = blueprint.tables[tableIndex];
  const unsupported = (detail: string): never => { throw new Error("blueprint-draft-unsupported", { cause: detail }); };
  if (!table) return unsupported("table");
  const aliases: Record<string, string> = {};
  const consumed = new Set<string>();
  const claimedAliases = new Set<string>();
  const columns: TableCreationDraft["columns"] = [];
  const mapping = (physical: string): any => table.columns.find((column: any) => column.physical_name === physical) ?? unsupported(physical);
  const stored = (physical: string): any => table.columns_json[table.columns.findIndex((column: any) => column.physical_name === physical)];
  const generated = (type: string): any[] => typeMeta[type]?.generated_columns ?? typeMeta[type]?.generatedColumns ?? [];
  const add = (name: string, fieldType: string, definition: any, linkedValue: TableCreationDraft["columns"][number]["linked_value"] = null) => {
    const baseType = fieldType.startsWith("link(") ? "link" : fieldType;
    const meta = typeMeta[baseType];
    if (!linkedValue && !meta?.declarable) unsupported(`${name}: ${fieldType}`);
    if (definition.boolean_ledger) unsupported(`${name}: boolean_ledger`);
    if (definition.rounding != null && definition.rounding !== 0 && definition.rounding !== 1) unsupported(`${name}: rounding`);
    columns.push({
      name, field_type: linkedValue ? "" : fieldType, linked_value: linkedValue,
      indexed: !meta?.compound && baseType !== "account" && baseType !== "link" && table.indexes_json.includes(name), quantity_ledger: !!definition.quantity_ledger,
      required: !!definition.required, rounded: definition.rounding === 1,
      currency: linkedValue ? "" : definition.currency ?? "", compound: !linkedValue && !!meta?.compound,
    });
  };
  const alias = (defaultName: string, column: any) => {
    if (claimedAliases.has(defaultName)) unsupported(defaultName);
    claimedAliases.add(defaultName);
    if (defaultName !== column.display_name) aliases[defaultName] = column.display_name;
    consumed.add(column.physical_name);
  };

  for (const column of table.columns) {
    const physical = column.physical_name;
    if (consumed.has(physical)) continue;
    if (table.accounting && Object.values(table.accounting).includes(physical)) {
      const debit = stored(table.accounting.debit);
      const credit = stored(table.accounting.credit);
      if (debit.currency !== credit.currency || debit.rounding !== credit.rounding) unsupported("accounting");
      add("accounting", "accounting", { currency: debit.currency, rounding: debit.rounding });
      for (const [role, source] of Object.entries(table.accounting)) alias(role, mapping(String(source)));
      continue;
    }
    if (column.generated_from_physical_column) continue;
    const fieldType = column.field_type.toLowerCase();
    const accountOwner = table.columns.find((candidate: any) => candidate.field_type.toLowerCase() === "account");
    if (fieldType === "account_currency" && accountOwner) continue;
    const projection = table.projections.find((candidate: any) => candidate.output_physical_column === physical);
    if (projection) {
      const link = table.links.find((candidate: any) => candidate.physical_column === projection.link_physical_column);
      if (!link) unsupported(column.display_name);
      const sourceTable = blueprint.tables.find((candidate: any) => candidate.global === link.target_global && candidate.name.toLowerCase() === link.target_table.toLowerCase());
      const sourceColumn = sourceTable?.columns.find((candidate: any) => candidate.physical_name === projection.source_physical_column);
      if (!sourceColumn) unsupported(column.display_name);
      add(column.display_name, "", stored(physical), { link_column: mapping(projection.link_physical_column).display_name, source_column: sourceColumn.display_name });
    } else {
      const link = table.links.find((candidate: any) => candidate.physical_column === physical);
      add(column.display_name, link ? `link(${link.target_table})` : fieldType, stored(physical));
    }
    consumed.add(physical);
    const companions = table.columns.filter((candidate: any) => candidate.generated_from_physical_column === physical
      || (fieldType === "account" && candidate.field_type.toLowerCase() === "account_currency"));
    for (const companion of companions) {
      const defaults = generated(fieldType).filter((candidate: any) => String(candidate.field_type ?? candidate.fieldType).toLowerCase() === companion.field_type.toLowerCase());
      if (defaults.length !== 1) unsupported(companion.display_name);
      const defaultName = String(defaults[0].name);
      const resolvedName = defaultName.startsWith(`${fieldType}_`) ? `${column.display_name}_${defaultName.slice(fieldType.length + 1)}` : defaultName;
      alias(resolvedName, companion);
    }
  }
  if (table.columns.some((column: any) => !consumed.has(column.physical_name))) unsupported(table.name);
  const declaredNames = new Set(columns.filter((column) => !column.compound).map((column) => column.name));
  const availableNames = new Set(declaredNames);
  const aliasSources = new Set<string>();
  for (const column of columns) {
    for (const companion of generated(column.field_type)) {
      const defaultName = String(companion.name);
      const resolvedName = defaultName.startsWith(`${column.field_type}_`) ? `${column.name}_${defaultName.slice(column.field_type.length + 1)}` : defaultName;
      aliasSources.add(resolvedName);
      availableNames.add(aliases[resolvedName] || resolvedName);
    }
  }
  for (const source of Object.keys(aliases)) if (!aliasSources.has(source)) unsupported(source);
  for (const name of [...table.indexes_json, ...table.row_display_columns]) if (!availableNames.has(name)) unsupported(name);
  return {
    tableName: table.name, global: table.global, columns, generatedAliases: aliases,
    generatedIndexes: table.indexes_json.filter((name: string) => !declaredNames.has(name)
      && !/^(?:account$|link(?:\(|$))/i.test(table.columns.find((column: any) => column.display_name === name)?.field_type ?? "")),
    rowDisplayColumns: [...table.row_display_columns],
  };
}
