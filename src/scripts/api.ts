import { invoke } from "@/shared/api/transport";
import type { ScriptEnforcement } from "@/shared/utils/protocolEnums";
import type { ReferenceCompletion, ReferenceContext } from "@/scripts/lib/steelReferences";

export { ScriptEnforcement, parseScriptEnforcement } from "@/shared/utils/protocolEnums";

export const scriptsApi = {
  getTableScripts: (profileName: string, tableName: string) => invoke<any>("get_table_scripts", { profileName, tableName }),
  completeLogicReferences: (source: string, cursor: number, context: ReferenceContext) =>
    invoke<ReferenceCompletion | null>("complete_logic_references", { source, cursor, context }),
  expandLogicReferences: (script: string, currentTable: string) =>
    invoke<string>("expand_logic_references", { script, currentTable }),
  postTableScript: (payload: { table_definition_id: number; target_column: string; script: string; description: string; display_equation?: string; enforcement?: ScriptEnforcement }) =>
    invoke<any>("post_table_script", { payload }),
};
