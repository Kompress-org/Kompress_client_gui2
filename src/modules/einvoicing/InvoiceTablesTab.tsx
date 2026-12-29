import { useId, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { invalidateModuleConfiguration } from "@/workspace/useModuleConfiguration";
import type { Channel } from "./api";
import { hasInvoiceRoute, SlovakPreset, tablesBlueprint, type SetupPreset, type TablePreview } from "./presets";
import { presetDescription, presetTitle, useInvoicePreviews, type InvoiceSetup } from "./useInvoiceSetup";

type Props = { profile: string; channels: Channel[]; presets: SetupPreset[]; installation: InvoiceSetup };

export function InvoiceTablesTab({ presets, ...props }: Props) {
  const admin = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const { previews, refresh } = useInvoicePreviews(props.profile, admin ? presets : undefined, props.channels);
  if (!presets.length) return <p>{tr("postman-tables-empty")}</p>;
  // Only administrators can preview the schema. A channel never identifies a particular address book.
  if (!admin) return <p>{tr(presets.some(item => hasInvoiceRoute(item, props.channels))
    ? "postman-tables-route" : "postman-tables-admin")}</p>;
  if (!previews) return <LoadingStatus label={tr("postman-preparing")} />;
  return <section className="grid min-w-0 grid-cols-1 gap-3 text-sm [overflow-wrap:anywhere]">
    {previews.map(item => <InvoiceTablesCard key={item.preset.name} {...props} {...item} refresh={refresh} />)}
  </section>;
}

function InvoiceTablesCard({ profile, channels, preset, installation, state, refresh }:
  Omit<Props, "presets"> & TablePreview & { refresh: () => void }) {
  const heading = useId();
  const blueprint = tablesBlueprint(preset, channels);
  const [error, setError] = useState("");
  const warehouse = preset.name === SlovakPreset.Warehouse;

  async function apply() {
    if (installation.running || !installation.current()) return;
    setError("");
    try {
      const result = await installation.prepare(blueprint, () => {}, installation.same);
      if (!result) return;
      if (result.kind === "conflict") return;
      if (result.kind === "applied") toast.success(tr(warehouse ? "postman-tables-warehouse-success" : "postman-tables-success"), { duration: 20000 });
      invalidateModuleConfiguration();
    } catch (cause) {
      if (installation.current()) setError(translateError(cause));
      else if (installation.same()) toast.error(translateError(cause), { duration: 20000 });
    }
  }

  return <Card role="group" aria-labelledby={heading} className="min-w-0 gap-3 p-4">
    <div className="grid gap-1">
      <h2 id={heading} className="text-base font-semibold">{presetTitle(preset)}</h2>
      <p>{presetDescription(preset)}</p>
      <p className="text-muted-foreground">{tr("postman-tables-profile", { profile })}</p>
    </div>
    {installation.running ? <LoadingStatus label={installation.running} /> : <>
      {state.kind === "conflict" && <FeedbackAlert tone="warning">
        <p>{tr("postman-tables-conflict")}</p>
        <ul className="list-disc pl-5">{state.items.map((item, index) => <li key={index}><bdi>{item}</bdi></li>)}</ul>
      </FeedbackAlert>}
      {(state.kind === "error" || error) && <ErrorAlert>{state.kind === "error" ? state.message : error}
        <RefreshButton onRefresh={refresh} />
      </ErrorAlert>}
      {!error && state.kind === "missing" && <Button size="sm" className="self-start"
        aria-describedby={heading} onClick={apply}>{tr("postman-tables-apply")}</Button>}
      {state.kind === "ready" && <Button size="sm" variant="secondary" className="self-start"
        aria-describedby={heading} disabled><Check />{tr("postman-tables-ready")}</Button>}
    </>}
  </Card>;
}
