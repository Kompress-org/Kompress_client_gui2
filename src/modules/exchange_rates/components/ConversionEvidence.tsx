import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { translate as tr } from "@/i18n";
import { moduleLabel } from "../../shared/ModuleSettings";

export function ConversionEvidence({ moduleId, evidenceJson }: { moduleId: string; evidenceJson: string }) {
  if (!moduleId && !evidenceJson) return null;
  return <div className="space-y-2 text-xs">
    {moduleId && <p>{tr("conversion-module", { module: moduleLabel(moduleId) })}</p>}
    {evidenceJson && <Disclosure>
      <DisclosureTrigger className="cursor-pointer font-medium">{tr("conversion-provider-evidence")}</DisclosureTrigger><DisclosureContent>
      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 max-md:[overflow-wrap:anywhere]">{evidenceJson}</pre>
    </DisclosureContent></Disclosure>}
  </div>;
}
