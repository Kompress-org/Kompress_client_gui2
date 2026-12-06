import { useTranslation as useUiLanguage } from "@/i18n";
import { translate as uiMessage } from "@/i18n";
import { Server } from "lucide-react";
import { useConnection } from "@/connection_management/store";

export function ActiveConnection() {
  useUiLanguage();
  const connection = useConnection((state) => state.active);
  return <>
    <Server />
    <span className="min-w-0 break-all">{connection?.name ?? uiMessage("settings-tab-connection")}</span>
  </>;
}
