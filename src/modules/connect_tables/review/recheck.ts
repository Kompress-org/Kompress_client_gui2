import type { RecordWarning } from "@/shared/record-warnings/RecordWarnings";

/** The person already saw that the postman could not be asked, so Allow goes on without another wait. */
export function unchecked(warnings: RecordWarning[]) {
  return warnings.some(warning => warning.kind?.UncheckedWarnings);
}

/** Whether something came up that was not beside Allow yet. */
export function hasNew(shown: RecordWarning[], latest: RecordWarning[]) {
  const seen = new Set(shown.map(warning => JSON.stringify(warning)));
  return latest.some(warning => !seen.has(JSON.stringify(warning)));
}
