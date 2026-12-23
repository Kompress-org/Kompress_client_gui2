import { useTranslation } from "@/i18n";

/** The name of a table, followed by the column a search found it by. */
export function TableLabel({ name, column }: { name: string; column?: string }) {
  const { t } = useTranslation();
  return <>
    {name}
    {column && <>{" "}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{t("table-match-column", { column })}</span></>}
  </>;
}
