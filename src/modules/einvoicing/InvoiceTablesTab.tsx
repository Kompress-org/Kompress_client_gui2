import { useEffect, useId, useState } from "react";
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
import { installed, tablesBlueprint, type SetupPreset, type TableState } from "./presets";
import { planInvoiceTables, type InvoiceSetup } from "./useInvoiceSetup";

type Props = { profile: string; channels: Channel[]; presets: SetupPreset[]; installation: InvoiceSetup };

export function InvoiceTablesTab({ presets, ...props }: Props) {
  return <section className="grid min-w-0 grid-cols-1 gap-3 text-sm [overflow-wrap:anywhere]">
    {presets.length === 0 && <p>{tr("postman-tables-empty")}</p>}
    {presets.map(preset => <InvoiceTablesCard key={preset.name} {...props} preset={preset} />)}
  </section>;
}

function InvoiceTablesCard({ profile, channels, preset, installation }: Omit<Props, "presets"> & { preset: SetupPreset }) {
  const heading = useId();
  const admin = useAuth(state => canManage(state.permissions, STRUCT_TABLE));
  const blueprint = tablesBlueprint(preset, channels);
  const [plan, setPlan] = useState<TableState>();
  // The server plans only for administrators. An invoice channel shows everybody else that the tables are there.
  const state: TableState | undefined = !admin && installed(preset, channels) ? { kind: "ready" } : plan;
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setPlan(undefined);
    setError("");
    void planInvoiceTables(profile, blueprint).then(result => {
      if (active) setPlan(result.state);
    }).catch(cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [profile, blueprint, revision, admin]);

  async function apply() {
    if (installation.running || !installation.current()) return;
    setError("");
    try {
      const result = await installation.prepare(blueprint, () => {}, installation.same);
      if (!result) return;
      if (result.kind === "conflict") return setPlan(result);
      if (result.kind === "applied") toast.success(tr("postman-tables-success"), { duration: 20000 });
      invalidateModuleConfiguration();
    } catch (cause) {
      if (installation.current()) setError(translateError(cause));
      else if (installation.same()) toast.error(translateError(cause), { duration: 20000 });
    }
  }

  const slovak = preset.name === "sk-efaktura-peppol-bis3";
  return <Card role="group" aria-labelledby={heading} className="min-w-0 gap-3 p-4">
    <div className="grid gap-1">
      <h2 id={heading} className="text-base font-semibold">{slovak ? tr("einvoicing-sk-title") : preset.name}</h2>
      <p>{slovak ? tr("postman-tables-description") : preset.description}</p>
      <p className="text-muted-foreground">{tr("postman-tables-profile", { profile })}</p>
    </div>
    {installation.running || (!state && !error) ? <LoadingStatus label={installation.running || tr("postman-preparing")} /> : <>
      {state?.kind === "conflict" && <FeedbackAlert tone="warning">
        <p>{tr("postman-tables-conflict")}</p>
        <ul className="list-disc pl-5">{state.items.map((item, index) => <li key={index}><bdi>{item}</bdi></li>)}</ul>
      </FeedbackAlert>}
      {!admin && state?.kind !== "ready" && <p>{tr("postman-tables-admin")}</p>}
      {admin && error && <ErrorAlert>{error}
        <RefreshButton onRefresh={() => setRevision(value => value + 1)} />
      </ErrorAlert>}
      {admin && !error && state?.kind === "missing" && <Button size="sm" className="self-start"
        aria-describedby={heading} onClick={apply}>{tr("postman-tables-apply")}</Button>}
      {state?.kind === "ready" && <Button size="sm" variant="secondary" className="self-start"
        aria-describedby={heading} disabled><Check />{tr("postman-tables-ready")}</Button>}
    </>}
  </Card>;
}
