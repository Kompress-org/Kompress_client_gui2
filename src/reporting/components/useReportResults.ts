import { useEffect, useState } from "react";
import { reportingApi } from "@/reporting/api";
import { loadDatasets, resultsForRequest, type ReportResults } from "@/reporting/lib/runtime";
import { ExecutionPurpose, type Asset, type ParameterBinding, type ViewPeriod } from "@/reporting/lib/contracts";
import { datasetViewPeriod } from "@/reporting/lib/viewPeriod";

export function useReportResults(asset: Asset, ids: string[], filters: ParameterBinding[], purpose: ExecutionPurpose, refresh: number, action: { panel_id: string; action_index: number }, enabled = true, viewPeriod: ViewPeriod | null = null) {
  const version = purpose === ExecutionPurpose.Preview ? asset.summary.draft_revision : asset.version;
  const key = JSON.stringify([asset.profile_name, asset.summary.id, version, ids, filters, purpose, action, enabled, viewPeriod, purpose === ExecutionPurpose.Preview ? asset.definition : null]);
  const [state, setState] = useState<ReportResults>({ key: "", refresh, results: {} });
  useEffect(() => {
    let current = true;
    setState((previous) => ({ key, refresh, results: resultsForRequest(previous, key, refresh) }));
    if (!enabled) return;
    void loadDatasets(ids, (dataset_id) => reportingApi.executeReportDataset({
      asset: { profile_name: asset.profile_name, asset_id: asset.summary.id }, version,
      dataset_id, filters, purpose, ...action,
      definition: purpose === ExecutionPurpose.Preview ? asset.definition : undefined,
      view_period: datasetViewPeriod(asset.datasets.find((snapshot) => snapshot.dataset_id === dataset_id)?.definition ?? ("Dataset" in asset.definition.content ? asset.definition.content.Dataset : undefined), viewPeriod),
    }), (id, result) => {
      if (result.status === "loading") return;
      setState((previous) => previous.key === key && previous.refresh === refresh
        ? { key, refresh, results: { ...previous.results, [id]: result } } : previous);
    }, () => current);
    return () => { current = false; };
  }, [key, refresh]);
  return resultsForRequest(state, key, refresh);
}
