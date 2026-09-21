import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "@/i18n";
import { formatTemporal, getDateOrder, isCanonicalDate, subscribeDateOrder } from "@/lib/temporal";
import { shiftCalendarDay } from "@/lib/temporalCalendar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function DatePicker({ id, label, value, onValueChange, min, max, disabled = false }: {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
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
  const grid = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);
  const month = cursor.slice(0, 7);
  const first = `${month}-01`;
  const offset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, index) => shiftCalendarDay(first, index - offset));
  const months = t("date-picker-months").split(",");
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" });
  useEffect(() => {
    if (open && focusDay.current) {
      grid.current?.querySelector<HTMLButtonElement>(`[data-date="${cursor}"]`)?.focus();
      focusDay.current = false;
    }
  }, [cursor, open]);
  const move = (date: string) => {
    if (!isCanonicalDate(date) || date < "0001-01-01") return;
    focusDay.current = true;
    setCursor(clamp(date));
  };
  const changeMonth = (amount: number) => {
    const date = new Date(`${first}T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + amount);
    setCursor(clamp(date.toISOString().slice(0, 10)));
  };
  const choose = (date: string) => { onValueChange(date); setOpen(false); };
  return <div className="relative">
    <Input id={id} type="date" value={value} min={min} max={max} disabled={disabled}
      className="pr-11" onChange={(event) => onValueChange(event.target.value)} />
    <Popover open={open && !disabled} onOpenChange={(next) => {
      setOpen(next);
      if (next) setCursor(clamp(isCanonicalDate(value) ? value : today));
    }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" disabled={disabled}
          className="absolute right-0.5 top-0.5 size-8" aria-label={t("date-picker-open", { field: label })}>
          <CalendarDays className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] p-3" aria-label={label}
        onOpenAutoFocus={(event) => { event.preventDefault(); grid.current?.querySelector<HTMLButtonElement>(`[data-date="${cursor}"]`)?.focus(); }}>
        <div className="mb-3 flex items-center gap-2">
          <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0"
            aria-label={t("date-picker-previous")} disabled={month <= lower.slice(0, 7)} onClick={() => changeMonth(-1)}><ChevronLeft /></Button>
          <select aria-label={t("date-picker-month")} className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background text-foreground px-1 text-sm"
            value={Number(cursor.slice(5, 7))} onChange={(event) => setCursor(clamp(`${cursor.slice(0, 4)}-${event.target.value.padStart(2, "0")}-01`))}>
            {months.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
          </select>
          <Input type="number" aria-label={t("date-picker-year")} className="h-8 w-20" min={1} max={9999}
            key={cursor.slice(0, 4)} defaultValue={Number(cursor.slice(0, 4))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} onBlur={(event) => {
              const year = Number(event.target.value);
              if (Number.isInteger(year) && year >= 1 && year <= 9999) setCursor(clamp(`${String(year).padStart(4, "0")}-${cursor.slice(5, 7)}-01`));
              else event.target.value = String(Number(cursor.slice(0, 4)));
            }} />
          <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0"
            aria-label={t("date-picker-next")} disabled={month >= upper.slice(0, 7)} onClick={() => changeMonth(1)}><ChevronRight /></Button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
          {Array.from({ length: 7 }, (_, index) => <span key={index} className="py-1">{weekday.format(new Date(`${shiftCalendarDay("2026-01-05", index)}T00:00:00Z`))}</span>)}
        </div>
        <div ref={grid} className="grid grid-cols-7 gap-0.5" onKeyDown={(event) => {
          const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
          const step = steps[event.key];
          if (step !== undefined) { event.preventDefault(); move(shiftCalendarDay(cursor, step)); }
          if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            const day = (new Date(`${cursor}T00:00:00Z`).getUTCDay() + 6) % 7;
            move(shiftCalendarDay(cursor, event.key === "Home" ? -day : 6 - day));
          }
        }}>
          {days.map((date) => !isCanonicalDate(date) || date < "0001-01-01" ? <span key={date} /> : <Button key={date} type="button" size="icon" variant={date === value ? "default" : "ghost"}
            data-date={date} aria-label={formatTemporal(date, order)} aria-pressed={date === value}
            aria-current={date === today ? "date" : undefined} tabIndex={date === cursor ? 0 : -1}
            disabled={!isCanonicalDate(date) || date < lower || date > upper} onClick={() => choose(date)}
            className={`size-9 ${date.slice(0, 7) !== month ? "text-muted-foreground" : ""} ${date === today ? "ring-1 ring-inset ring-primary" : ""}`}>
            {Number(date.slice(8, 10))}
          </Button>)}
        </div>
        <Button type="button" variant="outline" className="mt-3 w-full" disabled={today < lower || today > upper}
          onClick={() => choose(today)}>{t("date-picker-today")}</Button>
      </PopoverContent>
    </Popover>
  </div>;
}
