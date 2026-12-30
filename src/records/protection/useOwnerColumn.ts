import { useEffect, useState } from "react";
import { salesApi } from "@/modules/sales/api";
import { SALES_MODULE } from "@/modules/sales/contracts";
import { moduleScope } from "@/modules/shared/modules";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";

// Sales can declare a line link even when there is no general ownership policy.
export function useOwnerColumn(profile: string, table: string, declared?: string | null) {
  const modules = useModuleConfiguration(moduleScope(profile));
  const sales = !declared && modules.configuration?.effective_modules.includes(SALES_MODULE);
  const [line, setLine] = useState<{ profile: string; table: string; column?: string }>();
  useEffect(() => {
    if (!sales) return;
    let active = true;
    void salesApi.salesSetup(profile).then(setup => {
      const links = new Set(setup.bindings.flatMap(rule => rule.line_link_column_ids));
      const column = setup.tables.find(item => item.name === table)?.columns.find(item => links.has(item.id));
      if (active) setLine({ profile, table, column: column?.name });
    }).catch(() => { /* The write guard still checks owners the person cannot read. */ });
    return () => { active = false; };
  }, [profile, table, sales, modules.revision]);
  return declared || (sales && line?.profile === profile && line.table === table ? line.column : undefined);
}
