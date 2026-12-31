import { useEffect, useState, type ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { Disclosure, DisclosureContent, DisclosureTrigger } from "@/shared/layout/Disclosure";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { cn } from "@/shared/utils/utils";
import { ClosingRule } from "./ClosingRule";
import type { TemplateSetup } from "./useTemplateSetup";

/** Everything here is filled in already. It opens by itself only when the names do not lead to every column. */
export function TemplateAdvanced({ setup, disabled, children }: { setup: TemplateSetup; disabled: boolean; children?: ReactNode }) {
  const { state, form } = setup;
  const plan = state?.plan;
  const needed = !!state?.open;
  const [open, setOpen] = useState(needed);
  useEffect(() => { if (needed) setOpen(true); }, [needed]);

  return <Disclosure open={open} onOpenChange={setOpen} className="min-w-0 rounded-lg border">
    <DisclosureTrigger>{tr("text-template-advanced")}</DisclosureTrigger>
    <DisclosureContent className="space-y-4 p-3 text-sm">
      {state?.problem && <FeedbackAlert tone="warning">{state.problem}</FeedbackAlert>}
      {setup.canPlace && <fieldset className="min-w-0 space-y-1" disabled={disabled}>
        <legend className="mb-1 font-medium">{tr("profile-templates-save-to")}</legend>
        {[false, true].map(local => <label key={String(local)} className="flex items-center gap-2">
          <input type="radio" name="template-place" checked={form.local === local} onChange={() => setup.setPlace(local)} />
          {local ? tr("template-only-profile", { profile: form.profile }) : tr("profile-templates-library")}
        </label>)}
      </fieldset>}
      {form.local && form.profile && <p className="text-muted-foreground">{tr("profile-templates-scope", { profile: form.profile })}</p>}
      {!!plan?.connections.length && <fieldset className="min-w-0 space-y-2" disabled={disabled}>
        <legend className="mb-1 font-medium">{tr("documents-map-fields")}</legend>
        {plan.connections.map(({ key, label, options, value, fixed }) => <label key={key} className="grid min-w-0 items-center gap-1 sm:grid-cols-2">
          <span className="break-all">{label || tr("blueprint-detail-source-table")}</span>
          <select className={cn("min-w-0 rounded-md border bg-background p-2", !value && "border-warning-text")} value={value} disabled={fixed || !options.length}
            onChange={event => setup.choose(key, event.target.value)}>
            <option value="" disabled>{options.length ? "…" : tr("msg-no-results")}</option>
            {options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>)}
      </fieldset>}
      {plan && state?.closing && <ClosingRule table={plan.root} choices={state.closing} disabled={disabled} onChange={setup.setClosure}
        value={form.closure === undefined ? state.active?.issueClosure : form.closure} />}
      {children}
    </DisclosureContent>
  </Disclosure>;
}
