import { useTranslation } from "@/i18n";

/** The readable name of a table, followed by the column a search found it by or by its real name where that differs. */
export function TableLabel({ name, label, column }: { name: string; label: string; column?: string }) {
  const { t } = useTranslation();
  const detail = column ? t("table-match-column", { column }) : label !== name && name;
  return <>
    {label}
    {detail && <>{" "}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{detail}</span></>}
  </>;
}
