import { actionIn } from "@/shared/keybindings/keybindings";
import { useState, useSyncExternalStore, type ComponentProps } from "react";
import { CalendarDays } from "lucide-react";
import { useTranslation } from "@/i18n";
import { formatTemporal, getDateOrder, isCanonicalDate, subscribeDateOrder } from "@/shared/temporal/temporal";
import { calendarDate, calendarValue } from "@/shared/temporal/temporalCalendar";
import { Calendar } from "@/shared/ui/calendar";
import { cs, enUS, hu, sk } from "react-day-picker/locale";
import { Label } from "@/shared/ui/label";
import { Input } from "@/shared/ui/input";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { cn } from "@/shared/utils/utils";

export function DatePicker({ id, label, value, onValueChange, min, max, disabled = false, inputClassName, inputProps }: {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  inputClassName?: string;
  /** Extra attributes for the typed date, such as `autoFocus` or keyboard hints. */
  inputProps?: Omit<ComponentProps<typeof Input>, "id" | "type" | "value" | "min" | "max" | "disabled" | "className" | "onChange">;
}) {
  const { t, language } = useTranslation();
  const order = useSyncExternalStore(subscribeDateOrder, getDateOrder, getDateOrder);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const lower = min && isCanonicalDate(min) ? min : "0001-01-01";
  const upper = max && isCanonicalDate(max) ? max : "9999-12-31";
  const clamp = (date: string) => date < lower ? lower : date > upper ? upper : date;
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(today);
  const months = t("date-picker-months").split(",");
  const locale = language === "cs" ? cs : language === "sk" ? sk : language === "hu" ? hu : enUS;
  const choose = (date: string) => { onValueChange(date); setOpen(false); };
  return <div className="relative" data-slot="date-picker">
    <Input {...inputProps} id={id} type="date" value={value} min={min} max={max} disabled={disabled}
      className={cn("pr-11 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:pr-12", inputClassName)} onChange={(event) => onValueChange(event.target.value)} />
    <Popover open={open && !disabled} onOpenChange={(next) => {
      setOpen(next);
      if (next) setCursor(clamp(isCanonicalDate(value) ? value : today));
    }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" disabled={disabled}
          className="absolute right-0.5 top-0.5 size-8 [@media(pointer:coarse)]:right-0 [@media(pointer:coarse)]:top-0 [@media(pointer:coarse)]:size-11" aria-label={t("date-picker-open", { field: label })}>
          <CalendarDays className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto max-w-[calc(100vw-2rem)] p-0" aria-label={label}>
        <div className="flex items-center gap-2 px-3 pt-3">
          <Label htmlFor={`${id}-year`} className="text-sm">{t("date-picker-year")}</Label>
          <Input id={`${id}-year`} type="number" inputMode="numeric" className="ml-auto h-8 w-24 [@media(pointer:coarse)]:h-11" min={Number(lower.slice(0, 4))} max={Number(upper.slice(0, 4))}
            key={cursor.slice(0, 4)} defaultValue={Number(cursor.slice(0, 4))} onKeyDown={(event) => { if (actionIn(event.nativeEvent, "picker") === "select") { event.preventDefault(); event.currentTarget.blur(); } }} onBlur={(event) => {
              const year = Number(event.target.value);
              if (Number.isInteger(year) && year >= 1 && year <= 9999) setCursor(clamp(`${String(year).padStart(4, "0")}-${cursor.slice(5, 7)}-01`));
              else event.target.value = String(Number(cursor.slice(0, 4)));
            }} />
        </div>
        <Calendar
          className="[@media(pointer:coarse)]:[--cell-size:--spacing(10)]"
          mode="single"
          timeZone="UTC"
          locale={locale}
          weekStartsOn={1}
          fixedWeeks
          autoFocus
          captionLayout="dropdown-months"
          month={calendarDate(cursor)}
          onMonthChange={(date) => setCursor(clamp(calendarValue(date)))}
          selected={isCanonicalDate(value) ? calendarDate(value) : undefined}
          onSelect={(date) => { if (date) choose(calendarValue(date)); }}
          startMonth={calendarDate(lower)}
          endMonth={calendarDate(upper)}
          disabled={[{ before: calendarDate(lower) }, { after: calendarDate(upper) }]}
          formatters={{ formatMonthDropdown: (date) => months[date.getUTCMonth()] }}
          labels={{
            labelDayButton: (date) => formatTemporal(calendarValue(date), order),
            labelPrevious: () => t("date-picker-previous"),
            labelNext: () => t("date-picker-next"),
            labelMonthDropdown: () => t("date-picker-month"),
          }}
        />
        <div className="px-3 pb-3">
        <Button type="button" variant="outline" className="w-full [@media(pointer:coarse)]:h-11" disabled={today < lower || today > upper}
          onClick={() => choose(today)}>{t("date-picker-today")}</Button>
        </div>
      </PopoverContent>
    </Popover>
  </div>;
}
