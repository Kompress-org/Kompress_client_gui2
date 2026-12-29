import { useRef } from "react";
import { Link } from "react-router-dom";
import { canManage, STRUCT_VALIDATION } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { invalidateModuleConfiguration } from "@/workspace/useModuleConfiguration";
import type { InvoiceSetup } from "./useInvoiceSetup";
import type { TablePreview } from "./presets";
import { ChannelSettings, type Setup } from "./postman/ChannelSettings";

export type PostmanSetup = Setup & { saved: () => Promise<void> };

export function DigitalPostmanTab({ saved, installation, ...setup }: PostmanSetup & { installation: InvoiceSetup }) {
  const permissions = useAuth(state => state.permissions);
  const applied = useRef(false);

  async function prepare(preview: TablePreview, progress: (label: string) => void, valid: () => boolean) {
    const reviewed = preview.state.kind;
    if (reviewed !== "missing" && reviewed !== "ready") throw new Error(tr("einvoicing-preset-blocked"));
    const state = await installation.prepare(preview.preset.withoutChannel, progress, valid, reviewed);
    if (!state) return;
    if (state.kind === "conflict" || state.kind === "missing") throw new Error(tr("einvoicing-preset-blocked"));
    // Refreshing the workspace unmounts the form. Wait until the key is safely saved.
    if (state.kind === "applied" || reviewed === "missing") applied.current = true;
  }

  return <div className="grid min-w-0 grid-cols-1 gap-4">
    <ChannelSettings {...setup} current={installation.current} prepare={prepare} saved={async () => {
      if (applied.current) invalidateModuleConfiguration();
      else await saved();
    }} advanced={canManage(permissions, STRUCT_VALIDATION) &&
      <Button asChild size="sm" variant="outline" className="justify-self-start">
        <Link to="/admin" state={{ tab: "invoice-validation" }}>{tr("validator-title")}</Link>
      </Button>
    } />
  </div>;
}
