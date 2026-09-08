import { useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { api } from "@/api/tauri";
import { useModuleConfiguration } from "@/hooks/useModuleConfiguration";
import { EXCHANGE_RATES_MODULE, moduleScope } from "@/lib/modules";
import { currencyConversionOptions, defaultRateSelection, type CurrencyConversionOptions } from "@/lib/currencyConversion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ModuleNotice, moduleUnavailable } from "./ModuleNotice";
import { RateSelectionFields } from "./RateSelectionFields";

export function RecordConversionDialog({ profile, table, recordId, disabled, saveError, onSave }: {
  profile: string; table: string; recordId: string; disabled: boolean; saveError: string;
  onSave: (options: CurrencyConversionOptions | null, expectedAffectedProfiles: string[] | null) => Promise<boolean | void>;
}) {
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = moduleUnavailable(modules, EXCHANGE_RATES_MODULE);
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState(defaultRateSelection);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [pendingProfiles, setPendingProfiles] = useState<string[] | null>(null);
  async function save() {
    setError("");
    setAttempted(true);
    setSaving(true);
    try {
      const options = currencyConversionOptions(selection);
      const affected = recordId ? pendingProfiles ?? await api.getRecordUpdateImpact(profile, table, recordId) : null;
      if (affected?.length && pendingProfiles === null) { setPendingProfiles(affected); return; }
      if (await onSave(options, affected)) setOpen(false);
      else setPendingProfiles(null);
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith("conversion-") ? tr(cause.message) : translateError(cause));
    } finally {
      setSaving(false);
    }
  }
  return <Dialog open={open} onOpenChange={(next) => {
    if (saving) return;
    if (next) { setSelection({ ...defaultRateSelection(), mode: "explicit" }); setError(""); setAttempted(false); setPendingProfiles(null); }
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button variant="outline" size="sm" disabled={disabled}>{tr("conversion-save-with-options")}</Button></DialogTrigger>
    <DialogContent className="max-h-[90vh] overflow-auto">
      <DialogHeader><DialogTitle>{tr("conversion-save-with-options")}</DialogTitle><DialogDescription>{tr("conversion-record-hint")}</DialogDescription></DialogHeader>
      <ModuleNotice state={modules} module={EXCHANGE_RATES_MODULE} />
      <RateSelectionFields value={selection} onChange={setSelection} disabled={saving || blocked || pendingProfiles !== null} />
      {pendingProfiles && <Alert><AlertDescription>{tr("conversion-confirm-profiles", { profiles: pendingProfiles.join(", ") })}</AlertDescription></Alert>}
      {(error || attempted && saveError) && <Alert variant="destructive"><AlertDescription className="whitespace-pre-wrap">{error || saveError}</AlertDescription></Alert>}
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>{tr("common-cancel")}</Button>
        <Button disabled={disabled || saving || blocked} onClick={() => void save()}>{tr(saving ? "msg-working" : pendingProfiles ? "conversion-confirm-save" : "common-save")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
