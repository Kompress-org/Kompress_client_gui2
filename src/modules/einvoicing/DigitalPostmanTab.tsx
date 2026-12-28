import { useRef } from "react";
import { Link } from "react-router-dom";
import { canManage, STRUCT_VALIDATION } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { invalidateModuleConfiguration } from "@/workspace/useModuleConfiguration";
import type { InvoiceSetup } from "./useInvoiceSetup";
import { installed, type SetupPreset } from "./presets";
import { ChannelSettings, type Setup } from "./postman/ChannelSettings";

export type PostmanSetup = Setup & { saved: () => Promise<void> };

export function DigitalPostmanTab({ saved, installation, ...setup }: PostmanSetup & { installation: InvoiceSetup }) {
  const permissions = useAuth(state => state.permissions);
  const applied = useRef(new Set<string>());

  async function prepare(preset: SetupPreset, progress: (label: string) => void, valid: () => boolean) {
    if (installed(preset, setup.channels) || applied.current.has(preset.name)) return;
    const state = await installation.prepare(preset.withoutChannel, progress, valid);
    if (!state) return;
    if (state.kind === "conflict") throw new Error(tr("einvoicing-preset-blocked"));
    // Refreshing the workspace unmounts the form. Wait until the key is safely saved.
    applied.current.add(preset.name);
  }

  return <div className="grid min-w-0 grid-cols-1 gap-4">
    <ChannelSettings {...setup} current={installation.current} prepare={prepare} saved={async () => {
      if (applied.current.size) invalidateModuleConfiguration();
      else await saved();
    }} advanced={canManage(permissions, STRUCT_VALIDATION) &&
      <Button asChild size="sm" variant="outline" className="justify-self-start">
        <Link to="/admin" state={{ tab: "invoice-validation" }}>{tr("validator-title")}</Link>
      </Button>
    } />
  </div>;
}
