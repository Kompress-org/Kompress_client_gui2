import { useEffect, useRef, useState } from "react";
import { legalArchiveApi } from "@/modules/legal_archive/api";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import type { VerifyChainResult } from "./api";

/** Checks the archive's hash chain on request and shows the outcome inline. */
export function VerifyChainBar({ profile, revision = 0, disabled = false }: { profile: string; revision?: number; disabled?: boolean }) {
  useTranslation();
  const [result, setResult] = useState<VerifyChainResult | null>(null);
  const [error, setError] = useState(""); const [checking, setChecking] = useState(false);
  const current = useRef({ profile, revision });
  useEffect(() => { current.current = { profile, revision }; setResult(null); setError(""); setChecking(false); }, [profile, revision]);

  async function verify() {
    const asked = { profile, revision };
    setChecking(true); setResult(null); setError("");
    try {
      const outcome = await legalArchiveApi.archiveVerifyChain(asked.profile);
      if (current.current.profile === asked.profile && current.current.revision === asked.revision) setResult(outcome);
    } catch (cause) {
      if (current.current.profile === asked.profile && current.current.revision === asked.revision) setError(translateError(cause));
    } finally {
      if (current.current.profile === asked.profile && current.current.revision === asked.revision) setChecking(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="outline" disabled={disabled || checking || !profile} onClick={() => void verify()}>
      {tr(checking ? "legal-archive-verifying" : "legal-archive-verify")}
    </Button>
    {result?.valid && <Badge variant="secondary">{tr("legal-archive-verify-valid", { count: result.verified_count })}</Badge>}
    {result && !result.valid && <Badge variant="destructive" title={result.detail}>
      {result.broken_entry_id === null
        ? tr("legal-archive-verify-failed", { detail: result.detail })
        : tr("legal-archive-verify-broken", { id: String(result.broken_entry_id), detail: result.detail })}</Badge>}
    {error && <span className="text-sm text-destructive-text">{error}</span>}
  </div>;
}
