import { useCallback, useEffect, useState } from "react";
import { translateRefusal } from "@/i18n";
import { einvoicingApi, OriginalFile } from "../../api";

export type Target = { channel: string; id: string };
/** `xml` is missing while it is being read and when it could not be. */
export type Original = { xml?: string; error: string; retry: () => void };

/** The stored original of one invoice, read once for everything on its page. */
export function useOriginal(profile: string, { channel, id }: Target, wanted: boolean): Original {
  const [read, setRead] = useState<{ xml?: string; error: string }>({ error: "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    setRead({ error: "" });
    void einvoicingApi.originalFile(OriginalFile.Inbox, { profile_name: profile, channel, id }).then(xml => { if (active) setRead({ xml, error: "" }); },
      cause => { if (active) setRead({ error: translateRefusal(cause) }); });
    return () => { active = false; };
  }, [profile, channel, id, wanted, attempt]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  return { ...read, retry };
}
