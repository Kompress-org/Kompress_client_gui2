import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { api, type ImportProgress } from "@/api/tauri";
import { useTranslation } from "@/i18n";
import { MessageDialog } from "@/components/layout/MessageDialog";

export function ImportCompletionDialog() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const seen = useRef(new Set<string>());
  const [completed, setCompleted] = useState<ImportProgress | null>(null);

  useEffect(() => {
    let active = true;
    let pending = false;
    if (pathname === "/import") setCompleted(null);
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const current = await api.getCurrentImportProgress();
        if (!active || !current || current.status !== "succeeded" || seen.current.has(current.id)) return;
        seen.current.add(current.id);
        if (pathname !== "/import") setCompleted(current);
      } catch {} finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pathname]);

  return <MessageDialog
    open={completed !== null && pathname !== "/import"}
    onOpenChange={(open) => { if (!open) setCompleted(null); }}
    title={<span className="flex items-center gap-2">
      <CheckCircle2 className="h-5 w-5 text-success-text" />
      {t("import-success-title")}
    </span>}
    description={t("import-success-message", {
      inserted: completed?.insertedRows ?? 0,
      source_rows: completed?.totalRows ?? 0,
      table: completed?.tableName ?? "",
    })}
  />;
}
