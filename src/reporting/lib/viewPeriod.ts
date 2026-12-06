import { isCanonicalDate } from "../../shared/temporal/temporal.ts";
import type { DatasetDefinition, ViewPeriod } from "./contracts.ts";

export function validViewPeriod(period: ViewPeriod): boolean {
  return isCanonicalDate(period.start) && isCanonicalDate(period.end) && period.start <= period.end;
}

export function datasetViewPeriod(dataset: DatasetDefinition | undefined, period: ViewPeriod | null): ViewPeriod | null {
  return dataset?.view_date && period && validViewPeriod(period) ? { ...period } : null;
}
