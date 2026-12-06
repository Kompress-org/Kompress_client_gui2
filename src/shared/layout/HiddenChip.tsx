import { LockKeyhole } from "lucide-react";
import type { Availability } from "@/shared/api/transport";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { useTranslation } from "@/i18n";

export type HiddenEntry = { label: string; availability: Availability };

/** What unlocks a hidden part, addressed to this user. */
export function availabilityReason(availability: Availability, t: (key: string) => string): string {
  switch (availability.state) {
    case "ready":
      return "";
    case "no_access":
      return t("availability-access");
    case "needs_setup": {
      const you = availability.by === "you";
      switch (availability.step) {
        case "accounting_dates":
          return t(you ? "availability-accounting-dates-you" : "accounting-setup-permission");
        case "year_closing_module":
          return t(you ? "availability-year-closing-you" : "availability-year-closing-admin");
        case "enable_module":
          return t(you ? "availability-module-you" : "availability-module-admin");
      }
    }
  }
}

/** Ends a row of tabs or menu entries: says that more exists and what unlocks each part. */
export function HiddenChip({ entries }: { entries: HiddenEntry[] }) {
  const { t } = useTranslation();
  const hidden = entries.filter((entry) => entry.availability.state !== "ready");
  if (hidden.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="xs" className="gap-1 text-muted-foreground">
          <LockKeyhole className="size-3.5" />
          {t("availability-hidden", { count: hidden.length })}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-2 text-sm">
        <p className="font-medium">{t("availability-hidden-title")}</p>
        <ul className="space-y-1.5">
          {hidden.map((entry) => (
            <li key={entry.label}>
              <span className="font-medium">{entry.label}</span>
              <span className="block text-muted-foreground">{availabilityReason(entry.availability, t)}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
