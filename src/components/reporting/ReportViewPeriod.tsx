import { useId, useState, useSyncExternalStore } from "react";
import { CalendarDays, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { formatTemporal, getDateOrder, subscribeDateOrder } from "@/lib/temporal";
import type { ViewPeriod } from "@/lib/reporting/contracts";
import { validViewPeriod } from "@/lib/reporting/viewPeriod";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function ReportViewPeriod({ value, disabled, onChange }: { value: ViewPeriod | null; disabled: boolean; onChange: (period: ViewPeriod | null) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const order = useSyncExternalStore(subscribeDateOrder, getDateOrder);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ViewPeriod>({ start: "", end: "" });
  return <div className="flex flex-wrap items-center gap-2">
    <Popover open={open} onOpenChange={(next) => { if (next) setDraft(value ? { ...value } : { start: "", end: "" }); setOpen(next); }}>
      <PopoverTrigger asChild><Button type="button" variant="outline" disabled={disabled}><CalendarDays aria-hidden="true" />{t("reports-view-period")}</Button></PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] space-y-3" aria-label={t("reports-view-period")}>
        <p className="text-sm text-muted-foreground">{t("reports-view-period-help")}</p>
        <div className="space-y-1.5"><Label htmlFor={`${id}-from`}>{t("reports-period-from")}</Label>
          <DatePicker id={`${id}-from`} label={t("reports-period-from")} value={draft.start} disabled={disabled} onValueChange={(start) => setDraft((current) => ({ ...current, start }))} />
        </div>
        <div className="space-y-1.5"><Label htmlFor={`${id}-to`}>{t("reports-period-to")}</Label>
          <DatePicker id={`${id}-to`} label={t("reports-period-to")} value={draft.end} disabled={disabled} min={draft.start || undefined} onValueChange={(end) => setDraft((current) => ({ ...current, end }))} />
        </div>
        {draft.start && draft.end && !validViewPeriod(draft) && <p role="alert" className="text-sm text-destructive-text">{t("reports-period-invalid")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={disabled || !validViewPeriod(draft)} onClick={() => { onChange({ ...draft }); setOpen(false); }}>{t("reports-apply-view-period")}</Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{t("common-cancel")}</Button>
        </div>
      </PopoverContent>
    </Popover>
    {value ? <>
      <span className="text-sm" role="status">{formatTemporal(value.start, order)} – {formatTemporal(value.end, order)}</span>
      <Button type="button" variant="ghost" disabled={disabled} onClick={() => { onChange(null); setOpen(false); }}><X aria-hidden="true" />{t("reports-discard-view-period")}</Button>
    </> : <span className="text-sm text-muted-foreground">{t("reports-original-scope")}</span>}
  </div>;
}
