import { useTranslation } from "@/i18n";
import { PERIOD_OPEN, PERIOD_YEAR, PERIOD_MONTH, PERIOD_PARTIAL, type AccountingPeriod } from "@/lib/accounting";
import { accountingRangeLabel } from "@/lib/accountingWorkspace";
import { Badge } from "@/components/ui/badge";
import { uiText } from "@/lib/uiText";

export function ProfileAccountingPeriod({ period, approved = false }: { period: AccountingPeriod; approved?: boolean }) {
  const { t, language } = useTranslation();
  const typeKey = period.period_type === PERIOD_YEAR ? "accounting-type-year"
    : period.period_type === PERIOD_MONTH ? "accounting-type-month"
      : period.period_type === PERIOD_PARTIAL ? "accounting-type-partial" : null;
  return <div className="space-y-2">
    <p className="font-semibold">{period.profile_name}</p>
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm">{accountingRangeLabel(period.period_start, period.period_end, language)}</span>
      {typeKey && <Badge variant="secondary">{t(typeKey)}</Badge>}
      <Badge variant="outline">{t(approved ? "accounting-approved" : period.status === PERIOD_OPEN ? "accounting-open-for-posting" : "accounting-closed-for-posting")}</Badge>
    </div>
    <p className={uiText.hint}>{t(approved ? "accounting-approved-period-help" : period.status === PERIOD_OPEN ? "accounting-profile-dates-help" : "accounting-closed-period-help")}</p>
  </div>;
}
