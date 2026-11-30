import { useEffect, useRef, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { VerifyChainResult } from "./api";

/** Checks the archive's hash chain on request and shows the outcome inline. */
export function VerifyChainBar({ profile, disabled = false }: { profile: string; disabled?: boolean }) {
  useTranslation();
  const [result, setResult] = useState<VerifyChainResult | null>(null);
  const [error, setError] = useState(""); const [checking, setChecking] = useState(false);
  const current = useRef(profile);
  useEffect(() => { current.current = profile; setResult(null); setError(""); setChecking(false); }, [profile]);

  async function verify() {
    const asked = profile;
    setChecking(true); setResult(null); setError("");
    try { const outcome = await api.archiveVerifyChain(asked); if (current.current === asked) setResult(outcome); }
    catch (cause) { if (current.current === asked) setError(translateError(cause)); }
    finally { if (current.current === asked) setChecking(false); }
  }

  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="outline" disabled={disabled || checking || !profile} onClick={() => void verify()}>{tr("legal-archive-verify")}</Button>
    {result?.valid && <Badge variant="secondary">{tr("legal-archive-verify-valid", { count: result.verified_count })}</Badge>}
    {result && !result.valid && <Badge variant="destructive" title={result.detail}>
      {result.broken_entry_id === null
        ? tr("legal-archive-verify-failed", { detail: result.detail })
        : tr("legal-archive-verify-broken", { id: String(result.broken_entry_id), detail: result.detail })}</Badge>}
    {error && <span className="text-sm text-destructive-text">{error}</span>}
  </div>;
}
