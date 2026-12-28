import { useTranslation } from "@/i18n";
import { useDraftAction } from "@/shared/utils/useDraftAction";

export function useReportRemoval(draft: object | null, profile: string, busy = false) {
  const { t } = useTranslation();
  const run = useDraftAction([draft, profile, busy]);
  return (configured: boolean, label: string, name: string, remove: () => void) => {
    if (busy) return;
    void run(configured ? {
      title: label,
      description: t("reports-remove-setup", { name }),
      confirmLabel: label,
      destructive: true,
    } : null, remove);
  };
}
