import { useEffect, useRef, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { EXCHANGE_RATES_MODULE, moduleScope } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { ModuleNotice, moduleUnavailable } from "../../shared/ModuleNotice";

export function RecordConversionDialog({ profile, table, recordId, disabled, saveError, openRequest, onSave }: {
  profile: string; table: string; recordId: string; disabled: boolean; saveError: string; openRequest: number;
  onSave: (expectedAffectedProfiles: string[] | null) => Promise<boolean | void>;
}) {
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, EXCHANGE_RATES_MODULE);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [pendingProfiles, setPendingProfiles] = useState<string[] | null>(null);
  const handledRequest = useRef(openRequest);
  useEffect(() => {
    if (openRequest === handledRequest.current) return;
    handledRequest.current = openRequest;
    setError("");
    setAttempted(false);
    setPendingProfiles(null);
    setOpen(true);
  }, [openRequest]);
  async function save() {
    setError("");
    setAttempted(true);
    setSaving(true);
    try {
      const affected = recordId ? pendingProfiles ?? await recordsApi.getRecordUpdateImpact(profile, table, recordId) : null;
      if (affected?.length && pendingProfiles === null) { setPendingProfiles(affected); return; }
      if (await onSave(affected)) setOpen(false);
      else setPendingProfiles(null);
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith("conversion-") ? tr(cause.message) : translateError(cause));
    } finally {
      setSaving(false);
    }
  }
  return <Dialog open={open} onOpenChange={(next) => {
    if (saving) return;
    if (next) { setError(""); setAttempted(false); setPendingProfiles(null); }
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button variant="outline" size="sm" disabled={disabled}>{tr("conversion-confirm-save")}</Button></DialogTrigger>
    <DialogContent className="max-h-[90vh] overflow-auto">
      <DialogHeader><DialogTitle>{tr("conversion-confirm-save")}</DialogTitle><DialogDescription>{tr("conversion-row-choice-hint")}</DialogDescription></DialogHeader>
      <ModuleNotice state={modules} module={EXCHANGE_RATES_MODULE} />
      {pendingProfiles && <FeedbackAlert tone="info">{tr("conversion-confirm-profiles", { profiles: pendingProfiles.join(", ") })}</FeedbackAlert>}
      {(error || attempted && saveError) && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error || saveError}</ErrorAlert>}
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>{tr("common-cancel")}</Button>
        <Button disabled={disabled || saving || blocked} onClick={() => void save()}>{tr(saving ? "msg-working" : pendingProfiles ? "conversion-confirm-save" : "common-save")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
