import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { invoke } from "@/shared/api/transport";
import { parseModuleConfiguration, type ModuleDataAccessUpdate, type ModuleScope } from "@/modules/shared/modules";
import type { BlueprintSource, TableCreationDraft } from "@/tables/lib/blueprintDraft";
import type { PlanProfileBlueprintImportResponse } from "@/tables/lib/blueprintImportPlan";

export const workspaceApi = {
  listProfiles: () => invoke<string[]>("list_profiles"),
  getProfileTree: () => invoke<any>("get_profile_tree"),
  getProfileDetails: (profileName: string) => invoke<any>("get_profile_details", { profileName }),
  deleteProfile: (profileName: string) => invoke<any>("delete_profile", { profileName }),
  createProfile: (profileName: string, accountingCurrency?: string) =>
    invoke<{ profile_id: string }>("create_profile", { profileName, accountingCurrency: accountingCurrency ?? null }),
  copyProfile: (payload: any) => invoke<any>("copy_profile", { payload }),
  getModuleConfiguration: (scope: ModuleScope) => invoke<unknown>("get_module_configuration", { scope }).then(parseModuleConfiguration),
  setModuleConfiguration: (scope: ModuleScope, enabledModules: string[], accountingCurrency: string, dataAccessUpdates: ModuleDataAccessUpdate[] = []) =>
    invoke<unknown>("set_module_configuration", { scope, enabledModules, accountingCurrency, dataAccessUpdates }).then(parseModuleConfiguration),
  exportProfileBlueprint: (payload: any) => invoke<any>("export_profile_blueprint", { payload }),
  planProfileBlueprintImport: (payload: any) => invoke<PlanProfileBlueprintImportResponse>("plan_profile_blueprint_import", { payload }),
  importProfileBlueprint: (payload: any) => invoke<any>("import_profile_blueprint", { payload }),
  readBlueprint: (path: string, connectionsPath?: string) =>
    invoke<{ blueprint: BlueprintSource["blueprint"]; connectionsPath?: string | null }>("read_blueprint", { path, connectionsPath }),
  blueprintTableDraft: (path: string, tableIndex: number) =>
    invoke<TableCreationDraft>("blueprint_table_draft", { path, tableIndex }),
  logBlueprintImportStage: (stage: "opening-picker" | "cancelled" | "reading-file" | "rendering-preview" | "preview-rendered" | "failed") =>
    tauriInvoke<void>("log_blueprint_import_stage", { stage }).catch((error) => { console.error("Blueprint diagnostics failed", error); }),
};
