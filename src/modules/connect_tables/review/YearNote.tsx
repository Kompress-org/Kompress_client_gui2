import { useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import { translate as tr } from "@/i18n";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";
import type { OtherYear } from "../api";

export function YearNote({ year }: { year: OtherYear }) {
  const order = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const date = formatTemporal(year.date, order);
  return <span className="font-medium text-foreground">{year.profile_name
    ? tr("connect-review-other-year", { date, year: year.profile_name })
    : tr("connect-review-outside-year", { date })}</span>;
}

export function OpenYearButton({ year, onOpen, disabled }: { year: string; onOpen: (year: string) => void; disabled?: boolean }) {
  return <Button size="sm" className="h-auto min-h-8 max-w-full whitespace-normal" disabled={disabled} onClick={() => onOpen(year)}>
    {tr("connect-review-open-year", { year })}<ChevronRight />
  </Button>;
}
