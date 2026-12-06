import { useEffect, useState } from "react";
import { useAuth } from "@/auth/store";
import { translateError } from "@/i18n";
import { ExecutionPurpose, type Asset, type ParameterBinding, type ViewPeriod } from "@/reporting/lib/contracts";
import { newPanel } from "@/reporting/lib/designer";
import { defaultValues, mergeFilters } from "@/reporting/lib/runtime";
import { ReportFilterInput } from "./ReportFilterInput";
import { ReportViewPeriod } from "./ReportViewPeriod";
import { ReportPanelView } from "./ReportPanelView";
import { useReportResults } from "./useReportResults";

export function DatasetPreview({ asset, onFiltersChange, onViewPeriodChange }: { asset: Asset; onFiltersChange?: (filters: ParameterBinding[]) => void; onViewPeriodChange?: (period: ViewPeriod | null) => void }) {
  const [viewPeriod, setViewPeriod] = useState<ViewPeriod | null>(null);
  useEffect(() => { onViewPeriodChange?.(viewPeriod); }, [viewPeriod, onViewPeriodChange]);
  useEffect(() => () => onViewPeriodChange?.(null), [onViewPeriodChange]);
  const [filters, setFilters] = useState<ParameterBinding[]>([]);
  useEffect(() => { onFiltersChange?.(filters); }, [filters, onFiltersChange]);
  const timezone = useAuth((state) => state.timezone);
  const [panel] = useState(() => newPanel(asset.summary.id, asset.summary.title));
  const results = useReportResults(asset, [asset.summary.id], filters, ExecutionPurpose.Preview, 0, { panel_id: "", action_index: 0 }, true, viewPeriod);
  if (!("Dataset" in asset.definition.content)) return null;
  const dataset = asset.definition.content.Dataset;
  const state = results[asset.summary.id];
  return <div className="space-y-4">
    {dataset.view_date && <ReportViewPeriod value={viewPeriod} disabled={false} onChange={setViewPeriod} />}
    <div className="flex flex-wrap gap-4">{dataset.parameters.map((parameter) => <ReportFilterInput key={parameter.key} parameter={parameter}
      values={filters.find((binding) => binding.key === parameter.key)?.values ?? defaultValues(parameter, timezone)}
      onChange={(values) => setFilters((current) => mergeFilters(current, [{ key: parameter.key, values }]))} />)}</div>
    <ReportPanelView panel={panel} dataset={dataset} selectionKey={JSON.stringify([filters, viewPeriod])} state={state?.status === "ready" ? state : state?.status === "error" ? { status: "error", error: translateError(state.error) } : { status: "loading" }} />
  </div>;
}
