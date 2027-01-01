import { useEffect, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi, type SearchHit } from "@/records/api";
import { assessSearchHit, mayHaveMoreHits } from "@/records/lib/searchHit";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Button } from "@/shared/ui/button";
import type { Int64 } from "@/shared/utils/int64";
import type { Column } from "../api";
import { RecordButton } from "./RecordButton";
import { rowLabel } from "./values";

const PAGE_SIZE = 25;

// A finished line may carry only its state. Read the rows pointing to it by the saved link.
function useLinkedRecords(profile: string, table: string, column: string, source: Int64) {
  const [offset, setOffset] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void recordsApi.search(profile, table, "", [{ kind: "column", column, value: source, exact: true }], PAGE_SIZE, offset)
      .then(result => {
        if (!active) return;
        setHits(previous => offset ? [...previous, ...result.hits] : result.hits);
        setMore(mayHaveMoreHits(result, PAGE_SIZE));
      }, cause => {
        if (active) setError(translateError(cause));
      }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [profile, table, column, source, offset]);
  return { hits, error, loading, more, next: () => setOffset(hits.length) };
}

export function LinkedRecords({ profile, link, source }: { profile: string; link: Column; source: Int64 }) {
  const formatting = useRecordFormatting(profile);
  const { hits, error, loading, more, next } = useLinkedRecords(profile, link.table.name, link.name, source);
  return <div className="flex flex-wrap items-center gap-2">
    <span>{link.table.name}</span>
    {hits.map(hit => {
      const row = assessSearchHit(hit);
      if (row.kind !== "current") return null;
      const label = formatting.label(hit, "", link.table.name);
      return <RecordButton key={row.id} profile={profile} table={link.table} row={row.id} label={rowLabel(label, row.id)} />;
    })}
    {error ? <ErrorAlert>{error}</ErrorAlert> : loading ? <LoadingStatus label={tr("common-loading")} />
      : more && <Button size="sm" variant="outline" onClick={next}>{tr("gui-load-more")}</Button>}
  </div>;
}
