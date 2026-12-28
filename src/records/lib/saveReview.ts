type Period = { period_start: string; period_end: string; outside: number[] };

export async function reviewRecordSave(
  current: () => boolean, visible: () => boolean, hasResets: boolean,
  lookup: () => Promise<Period | null>, ask: (answer: Period | null) => Promise<boolean>,
) {
  const answer = await lookup();
  if (!current()) return false;
  // A mounted buffer can finish saving in the background. Only a question needs the foreground.
  if (!answer?.outside.length && !hasResets) return true;
  if (!visible()) throw { i18n_key: "record-review-inactive" };
  return await ask(answer) && current();
}
