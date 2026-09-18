import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { loadDatasets, type DatasetState } from "@/lib/reporting/runtime";
import { ExecutionPurpose, type Asset, type ParameterBinding } from "@/lib/reporting/contracts";

export function useReportResults(asset: Asset, ids: string[], filters: ParameterBinding[], purpose: ExecutionPurpose, refresh: number, action: { panel_id: string; action_index: number }, enabled = true) {
  const version = purpose === ExecutionPurpose.Preview ? asset.summary.draft_revision : asset.version;
  const key = JSON.stringify([asset.profile_name, asset.summary.id, version, ids, filters, purpose, refresh, action, enabled, purpose === ExecutionPurpose.Preview ? asset.definition : null]);
  const [state, setState] = useState<{ key: string; results: Record<string, DatasetState> }>({ key: "", results: {} });
  useEffect(() => {
    let current = true;
    setState({ key, results: {} });
    if (!enabled) return;
    void loadDatasets(ids, (dataset_id) => api.executeReportDataset({
      asset: { profile_name: asset.profile_name, asset_id: asset.summary.id }, version,
      dataset_id, filters, purpose, ...action,
      definition: purpose === ExecutionPurpose.Preview ? asset.definition : undefined,
    }), (id, result) => setState((previous) => ({ key, results: { ...(previous.key === key ? previous.results : {}), [id]: result } })), () => current);
    return () => { current = false; };
  }, [key]);
  return state.key === key ? state.results : {};
}
