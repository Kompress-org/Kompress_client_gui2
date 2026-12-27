import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import { Button } from "@/shared/ui/button";

type History = {
  read: boolean | null; downloaded: boolean | null; incomplete: boolean;
  downloads: { at: string | null; actor: string | null; source: string | null }[];
};

export function DownloadHistory({ profile, item }: { profile: string; item: { id: string; channel: string } }) {
  const [history, setHistory] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setBusy(true); setError("");
    try {
      setHistory(await invoke<History>("einvoicing_download_history", {
        target: { profile_name: profile, channel: item.channel, id: item.id },
      }));
    } catch (cause) { setError(translateError(cause)); }
    finally { setBusy(false); }
  }
  return <section className="grid min-w-0 gap-2 text-sm [overflow-wrap:anywhere]">
    <Button className="justify-self-start" size="sm" variant="outline" disabled={busy} onClick={load}>
      {tr(busy ? "common-loading" : "postman-downloads")}
    </Button>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {history && <>
      <p>{tr("postman-preview-status")}</p>
      {history.read != null && <span>{tr("postman-read", { answer: tr(history.read ? "common-yes" : "common-no") })}</span>}
      {history.downloaded != null && <span>{tr("postman-downloaded", { answer: tr(history.downloaded ? "common-yes" : "common-no") })}</span>}
      {history.incomplete && <p>{tr("postman-incomplete")}</p>}
      {!history.incomplete && !history.downloads.length && <p>{tr("postman-no-downloads")}</p>}
      <ol className="max-h-44 overflow-auto">
        {history.downloads.map((row, i) => <li key={i}>
          <bdi>{[row.at && formatLocalDateTime(row.at, "minute"), row.source, row.actor].filter(Boolean).join(" · ")}</bdi>
        </li>)}
      </ol>
    </>}
  </section>;
}
