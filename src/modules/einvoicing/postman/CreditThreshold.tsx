import { useState } from "react";
import { translate as tr, translateRefusal } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { accountTarget, type Channel } from "./model";

/** iPoštár documents how to save this limit, but not where the saved one can be read. */
export function CreditThreshold({ channel }: { channel: Channel }) {
  const [pct, setPct] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true); setSaved(false); setError("");
    try {
      await invoke("einvoicing_set_threshold", { account: accountTarget(channel), pct: Number(pct) });
      setSaved(true);
    } catch (cause) { setError(translateRefusal(cause)); }
    finally { setBusy(false); }
  }
  return <form className="grid min-w-0 gap-2 text-sm" onSubmit={event => { event.preventDefault(); void save(); }}>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 gap-1">{tr("postman-threshold-label")}
        <Input className="w-24" inputMode="numeric" value={pct} disabled={busy}
          onChange={event => { setPct(event.target.value); setSaved(false); }} />
      </label>
      <Button type="submit" size="sm" variant="outline" disabled={busy || !/^\d{1,3}$/.test(pct) || Number(pct) > 100}>
        {tr("postman-save-threshold")}
      </Button>
    </div>
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {saved && <FeedbackAlert tone="success">{tr("postman-threshold-saved")}</FeedbackAlert>}
  </form>;
}
