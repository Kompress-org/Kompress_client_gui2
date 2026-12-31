import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";

/** Where a new template is saved. Only administrators choose, and only outside the global profile. */
export function TemplateScopeSetting({ profile, profileLocal, disabled, onChange }: {
  profile: string;
  profileLocal: boolean;
  disabled: boolean;
  onChange: (profileLocal: boolean) => void;
}) {
  return <fieldset className="min-w-0 space-y-2 rounded-lg border p-4 max-sm:p-3" disabled={disabled}>
    <legend className="px-1 text-sm font-semibold">{tr("profile-templates-save-to")}</legend>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant={profileLocal ? "outline" : "default"} aria-pressed={!profileLocal}
        onClick={() => onChange(false)}>{tr("profile-templates-library")}</Button>
      <Button type="button" variant={profileLocal ? "default" : "outline"} aria-pressed={profileLocal}
        onClick={() => onChange(true)}>{tr("profile-templates-title")}</Button>
    </div>
    <p className="text-sm text-muted-foreground">
      {profileLocal ? tr("profile-templates-scope", { profile }) : tr("template-workspace-shared")}
    </p>
  </fieldset>;
}
