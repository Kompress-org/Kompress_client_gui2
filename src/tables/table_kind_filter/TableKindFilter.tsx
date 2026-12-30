import { useTranslation } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { ManagedTableKind } from "@/shared/utils/protocolEnums";
import { cn } from "@/shared/utils/utils";
import { TABLE_KINDS, tableKindShortcut, useTableKindFilter } from "./hiddenTableKinds";

const LABELS = {
  [ManagedTableKind.Dynamic]: { labelKey: "table-kind-filter-user", titleKey: "table-kind-user" },
  [ManagedTableKind.SystemEditable]: { labelKey: "table-kind-filter-system", titleKey: "table-kind-system" },
  [ManagedTableKind.SystemLocked]: { labelKey: "table-kind-filter-locked", titleKey: "table-kind-system-locked" },
};

/**
 * The User / System / Locked toggles, shared by every list of tables. `kinds` limits them to what a list can offer.
 * `shortcuts` shows the keys of a picker whose input handles `toggleTableKindByKey`.
 */
export function TableKindFilter({ kinds = TABLE_KINDS, shortcuts = false, className }: {
  kinds?: readonly ManagedTableKind[]; shortcuts?: boolean; className?: string;
}) {
  const { t } = useTranslation();
  const hidden = useTableKindFilter((state) => state.hidden);
  const toggle = useTableKindFilter((state) => state.toggle);
  return (
    <div
      role="group"
      aria-label={t("table-kind-filter-label")}
      className={cn("flex flex-wrap items-center gap-1.5", className)}
      // Inside a command list, Enter would also choose the highlighted table.
      onKeyDown={(event) => { if (event.key === "Enter") event.stopPropagation(); }}
      // A click leaves the focus in the search input next to the toggles.
      onMouseDown={(event) => event.preventDefault()}
    >
      {kinds.map((kind) => {
        const visible = !hidden.includes(kind);
        return (
          <Button
            key={kind}
            type="button"
            size="sm"
            reserveBorder
            variant={visible ? "secondary" : "outline"}
            className={`h-7 px-2 text-xs [@media(pointer:coarse)]:min-h-11 ${visible ? "" : "text-muted-foreground line-through"}`}
            aria-pressed={visible}
            aria-keyshortcuts={shortcuts ? tableKindShortcut(kind) : undefined}
            title={t(LABELS[kind].titleKey)}
            onClick={() => toggle(kind)}
          >
            {t(LABELS[kind].labelKey)}
            {shortcuts && <kbd aria-hidden="true" className="text-[10px] font-normal text-muted-foreground [@media(pointer:coarse)]:hidden">{tableKindShortcut(kind)}</kbd>}
          </Button>
        );
      })}
    </div>
  );
}
