import { translate as tr } from "@/i18n";
import { resolveProfileAlias } from "./effectiveTableSetup";

export function tableProfile(table: any, fallback: string) {
  return resolveProfileAlias(table, fallback);
}

export function profileMetadataError(name: string, resolution: ReturnType<typeof resolveProfileAlias>) {
  const fields = resolution.conflict ? tr("table-profile-alias-conflict") : tr("table-profile-metadata-invalid");
  return tr("ui-cannot-open-name-malformed-table-metadata-fields", { name: name, fields: fields });
}
