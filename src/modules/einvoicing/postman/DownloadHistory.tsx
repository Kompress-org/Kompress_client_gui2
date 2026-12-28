import { useState } from "react";
import { translate as tr, translateRefusal } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";

type History = { read: boolean | null; downloaded: boolean | null };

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
    } catch (cause) { setError(translateRefusal(cause)); }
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
    </>}
  </section>;
}
