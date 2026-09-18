import { useEffect, useState } from "react";
import { useAuth } from "@/stores/app";
import { translateError } from "@/i18n";
import { ExecutionPurpose, type Asset, type ParameterBinding } from "@/lib/reporting/contracts";
import { newPanel } from "@/lib/reporting/designer";
import { defaultValues, mergeFilters } from "@/lib/reporting/runtime";
import { ReportFilterInput } from "./ReportFilterInput";
import { ReportPanelView } from "./ReportPanelView";
import { useReportResults } from "./useReportResults";

export function DatasetPreview({ asset, onFiltersChange }: { asset: Asset; onFiltersChange?: (filters: ParameterBinding[]) => void }) {
  const [filters, setFilters] = useState<ParameterBinding[]>([]);
  useEffect(() => { onFiltersChange?.(filters); }, [filters, onFiltersChange]);
  const timezone = useAuth((state) => state.timezone);
  const [panel] = useState(() => newPanel(asset.summary.id, asset.summary.title));
  const results = useReportResults(asset, [asset.summary.id], filters, ExecutionPurpose.Preview, 0, { panel_id: "", action_index: 0 });
  if (!("Dataset" in asset.definition.content)) return null;
  const dataset = asset.definition.content.Dataset;
  const state = results[asset.summary.id];
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-4">{dataset.parameters.map((parameter) => <ReportFilterInput key={parameter.key} parameter={parameter}
      values={filters.find((binding) => binding.key === parameter.key)?.values ?? defaultValues(parameter, timezone)}
      onChange={(values) => setFilters((current) => mergeFilters(current, [{ key: parameter.key, values }]))} />)}</div>
    <ReportPanelView panel={panel} dataset={dataset} state={state?.status === "ready" ? state : state?.status === "error" ? { status: "error", error: translateError(state.error) } : { status: "loading" }} />
  </div>;
}
