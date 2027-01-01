/** As LocalValidatorStatus in einvoicing.proto. A file check cannot establish Passed. */
export const LocalValidatorStatus = {
  Available: 1, Missing: 2, NotExecutable: 3, Passed: 4, TimedOut: 5, Failed: 6,
  InvalidReport: 7, WrongVersion: 8, IncorrectResult: 9, Busy: 10,
} as const;
export type LocalValidatorStatus = typeof LocalValidatorStatus[keyof typeof LocalValidatorStatus];
export type LocalValidator = { id: string; name: string; status: LocalValidatorStatus };
export type LocalValidatorDraft = { enabled: boolean; ordered_ids: string[] };
export type LocalValidatorSettings = LocalValidatorDraft & {
  validators: LocalValidator[]; rules_version: string; settings_token: string; using_server_defaults: boolean;
};
export type SetLocalValidatorSettingsRequest = LocalValidatorDraft & { settings_token: string };
export type TestLocalValidatorResponse = { id: string; status: LocalValidatorStatus; rules_version: string };

export const validatorStatusMessage: Record<LocalValidatorStatus, string> = {
  [LocalValidatorStatus.Available]: "validator-available",
  [LocalValidatorStatus.Missing]: "validator-missing",
  [LocalValidatorStatus.NotExecutable]: "validator-permission",
  [LocalValidatorStatus.Passed]: "validator-passed",
  [LocalValidatorStatus.TimedOut]: "validator-timeout",
  [LocalValidatorStatus.Failed]: "validator-failed",
  [LocalValidatorStatus.InvalidReport]: "validator-report",
  [LocalValidatorStatus.WrongVersion]: "validator-version",
  [LocalValidatorStatus.IncorrectResult]: "validator-incorrect",
  [LocalValidatorStatus.Busy]: "validator-busy",
};

export function validSelection(draft: LocalValidatorDraft, validators: LocalValidator[]) {
  const ids = new Set(validators.map(v => v.id));
  return typeof draft.enabled === "boolean" && Array.isArray(draft.ordered_ids)
    && (!draft.enabled || draft.ordered_ids.length > 0)
    && new Set(draft.ordered_ids).size === draft.ordered_ids.length
    && draft.ordered_ids.every(id => ids.has(id));
}

export function validValidatorSettings(settings: LocalValidatorSettings) {
  return !!settings && typeof settings.rules_version === "string" && !!settings.rules_version
    && typeof settings.settings_token === "string" && !!settings.settings_token
    && typeof settings.using_server_defaults === "boolean"
    && Array.isArray(settings.validators)
    && settings.validators.every(v => !!v && typeof v.id === "string" && !!v.id
      && typeof v.name === "string" && !!v.name
      && (v.status === LocalValidatorStatus.Available || v.status === LocalValidatorStatus.Missing
        || v.status === LocalValidatorStatus.NotExecutable))
    && new Set(settings.validators.map(v => v.id)).size === settings.validators.length
    && validSelection(settings, settings.validators);
}

export function selectionChanged(settings: LocalValidatorSettings, draft: LocalValidatorDraft) {
  return draft.enabled !== settings.enabled || draft.ordered_ids.length !== settings.ordered_ids.length
    || draft.ordered_ids.some((id, i) => id !== settings.ordered_ids[i]);
}

export function canSaveSelection(settings: LocalValidatorSettings, draft: LocalValidatorDraft) {
  return settings.validators.length > 0 && validSelection(draft, settings.validators)
    && (settings.using_server_defaults || selectionChanged(settings, draft));
}

export function validatorOrder(ids: string[], id: string, action: "select" | "remove" | "up" | "down") {
  const index = ids.indexOf(id);
  if (action === "select") return index < 0 ? [...ids, id] : ids;
  if (action === "remove") return ids.filter(item => item !== id);
  const target = action === "up" ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= ids.length) return ids;
  const changed = [...ids];
  [changed[index], changed[target]] = [changed[target], changed[index]];
  return changed;
}

export function orderedValidators(validators: LocalValidator[], ids: string[]) {
  const positions = new Map(ids.map((id, index) => [id, index]));
  return [...validators].sort((a, b) => (positions.get(a.id) ?? ids.length) - (positions.get(b.id) ?? ids.length));
}

/** Tests also cover unselected helpers. Never start the next process in a different session. */
export async function testValidators(
  ids: string[],
  rulesVersion: string,
  test: (id: string) => Promise<TestLocalValidatorResponse>,
  current: () => boolean,
  onStart: (id: string) => void,
  onResult: (result: TestLocalValidatorResponse) => void,
) {
  for (const id of ids) {
    if (!current()) return "cancelled";
    onStart(id);
    const result = await test(id);
    if (!current()) return "cancelled";
    if (!result || result.id !== id || result.rules_version !== rulesVersion
      || !Object.values(LocalValidatorStatus).includes(result.status)
      || result.status === LocalValidatorStatus.Available) return "stale";
    onResult(result);
  }
  return "complete";
}
