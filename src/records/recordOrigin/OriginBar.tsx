import { translate as tr } from "@/i18n";
import type { RecordOrigin } from "./origin";

export function OriginBar({ origin }: { origin: RecordOrigin }) {
  return <p className="mx-2 shrink-0 border-b px-2 py-2.5 text-sm [overflow-wrap:anywhere]">
    <bdi className="font-medium">{origin.title}</bdi>
    <span className="text-muted-foreground"> · {tr("record-origin-help")}</span>
  </p>;
}
