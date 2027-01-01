import { translate as tr } from "@/i18n";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";

/** One setting as it is saved now and as the person has it. Empty text means that it is not set. */
export type SettingDifference = { name: string; saved: string; edited: string };

/** Another person saved the same settings. Both are shown, and nothing is saved before one is chosen. */
export function SettingsConflict({ differences, disabled, onTakeSaved, onKeepEdited }: {
  differences: SettingDifference[]; disabled?: boolean; onTakeSaved: () => void; onKeepEdited: () => void;
}) {
  const shown = (value: string) => value || tr("settings-conflict-unset");
  return <FeedbackAlert tone="warning" descriptionClassName="space-y-2">
    <p>{tr("settings-conflict")}</p>
    <ul className="max-h-64 list-disc space-y-1 overflow-y-auto pl-5 break-words">
      {differences.map(({ name, saved, edited }) => <li key={name}>
        {tr("settings-conflict-line", { name, saved: shown(saved), edited: shown(edited) })}
      </li>)}
    </ul>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onTakeSaved}>{tr("settings-conflict-take-saved")}</Button>
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onKeepEdited}>{tr("settings-conflict-keep-edited")}</Button>
    </div>
  </FeedbackAlert>;
}

/** The table changed and the current settings could not be read yet. */
export function SettingsOutdated({ reading, onRefresh }: { reading: boolean; onRefresh: () => Promise<void> }) {
  return <FeedbackAlert tone="warning" descriptionClassName="flex flex-wrap items-center gap-2">
    <span className="min-w-0 flex-[1_1_16rem]">{tr("settings-outdated")}</span>
    <RefreshButton loading={reading} onRefresh={onRefresh} />
  </FeedbackAlert>;
}
