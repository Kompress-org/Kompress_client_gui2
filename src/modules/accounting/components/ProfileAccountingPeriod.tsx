import { useTranslation } from "@/i18n";
import { PERIOD_OPEN, type AccountingPeriod } from "@/modules/accounting/lib/accounting";
import { accountingRangeLabel } from "@/modules/accounting/lib/accountingWorkspace";
import { Badge } from "@/shared/ui/badge";
import { Hint } from "@/shared/ui/hint";

export function ProfileAccountingPeriod({ period, approved = false }: { period: AccountingPeriod; approved?: boolean }) {
  const { t, language } = useTranslation();
  return <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
    <span className="font-medium">{period.profile_name}</span>
    <span aria-hidden className="text-muted-foreground">·</span>
    <span>{accountingRangeLabel(period.period_start, period.period_end, language)}</span>
    <Badge variant="outline">{t(approved ? "accounting-approved" : period.status === PERIOD_OPEN ? "accounting-open-for-posting" : "accounting-closed-for-posting")}</Badge>
    <Hint id={approved ? "accounting-approved-period-help" : period.status === PERIOD_OPEN ? "accounting-profile-dates-help" : "accounting-closed-period-help"} />
  </div>;
}
