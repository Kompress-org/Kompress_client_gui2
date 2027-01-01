import { isLaterRevision, type Int64 } from "../../shared/utils/int64.ts";

/**
 * Settings of a table in an editor. `saved` is one answer of the server with its table revision,
 * and a save names that revision. A later one never replaces it alone: it says that something
 * changed, and only reading again tells whether that is what the person is editing.
 */
export type EditedSettings<S, D> = {
  saved: S;
  draft: D;
  /** The table moved on since `saved` was read. Nothing is saved before it was read again. */
  outdated: boolean;
  /** What is saved now, when it differs from what the edits started from. The person decides. */
  conflict: S | null;
};

export type SettingsRules<S, D> = {
  revision: (saved: S) => Int64;
  draft: (saved: S) => D;
  same: (left: D, right: D) => boolean;
};

export function openSettings<S, D>(rules: SettingsRules<S, D>, saved: S): EditedSettings<S, D> {
  return { saved, draft: rules.draft(saved), outdated: false, conflict: null };
}

export function settingsDirty<S, D>(rules: SettingsRules<S, D>, view: EditedSettings<S, D>): boolean {
  return !rules.same(view.draft, rules.draft(view.saved));
}

/** Whether `revision` is later than everything this editor has read. */
export function settingsBehind<S, D>(rules: SettingsRules<S, D>, view: EditedSettings<S, D>, revision: Int64): boolean {
  return isLaterRevision(revision, rules.revision(view.conflict ?? view.saved));
}

export function outdateSettings<S, D>(view: EditedSettings<S, D>): EditedSettings<S, D> {
  return { ...view, outdated: true };
}

/** `now` was read from the server. Edits stay, and only go on by themselves when nothing under them changed. */
export function refreshSettings<S, D>(rules: SettingsRules<S, D>, view: EditedSettings<S, D>, now: S): EditedSettings<S, D> {
  // A save that finished while this was read knows more.
  if (isLaterRevision(rules.revision(view.saved), rules.revision(now))) return view;
  // Nothing edited, or the same change was saved by somebody else.
  if (!settingsDirty(rules, view) || rules.same(view.draft, rules.draft(now))) return openSettings(rules, now);
  return rules.same(rules.draft(now), rules.draft(view.saved))
    ? { saved: now, draft: view.draft, outdated: false, conflict: null }
    : { ...view, outdated: false, conflict: now };
}

/** The person gives up the edits. Settings that wait to be read again still do. */
export function takeSavedSettings<S, D>(rules: SettingsRules<S, D>, view: EditedSettings<S, D>): EditedSettings<S, D> {
  return { ...openSettings(rules, view.conflict ?? view.saved), outdated: view.outdated };
}

/** The person saw what is saved now and goes on with the edits. They still have to be saved. */
export function keepEditedSettings<S, D>(view: EditedSettings<S, D>): EditedSettings<S, D> {
  return view.conflict ? { ...view, saved: view.conflict, conflict: null } : view;
}

/** Whether a save would be based on the settings the person has seen. */
export function settingsCurrent<S, D>(view: EditedSettings<S, D>): boolean {
  return !view.outdated && !view.conflict;
}
