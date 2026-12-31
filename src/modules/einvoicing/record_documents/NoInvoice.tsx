import { translate as tr } from "@/i18n";
import type { RecordInvoices } from "./api";
import { conditionText } from "./model";

/** Says what the record still needs before a connection makes its invoice. */
export function NoInvoice({ followed, conditions }: Pick<RecordInvoices, "followed" | "conditions">) {
  return <div className="max-w-72 space-y-1 p-2 text-sm">
    <p>{tr(followed ? "record-docs-none" : "record-docs-not-followed")}</p>
    {conditions.length > 0 && <>
      <p className="text-muted-foreground">{tr("record-docs-needs")}</p>
      <ul className="list-inside list-disc">{conditions.map(condition => conditionText(condition))
        .map(text => <li key={text}><bdi>{text}</bdi></li>)}</ul>
    </>}
  </div>;
}
