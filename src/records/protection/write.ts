import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import { saveWithReview, type OwnerMovePreview } from "../lib/ownerMoves.ts";
import { covers, type Confirmation, type Edit, type Pass, type ProtectedRecord, type Subject } from "./model.ts";

export type Prompt = Subject & { columns: string[]; explainOnly?: boolean; refused?: boolean; stale?: boolean; signal?: AbortSignal };
export type Ask = (prompt: Prompt) => Promise<Pass | null>;

// Refusals name the table owner. The confirmation belongs to the workspace that submitted the edit.
function matchesRefusal(submitted: ProtectedRecord, refused: ProtectedRecord) {
  return submitted.table === refused.table && submitted.id === refused.id
    && (submitted.profile === refused.profile || refused.profile === "global");
}

// Owned by one live editor. Never attach a pass to a row or a kept draft.
export class EditSession {
  pass: Pass | null = null;
  private controller = new AbortController();
  private changed: () => void;

  constructor(changed: () => void) {
    this.changed = changed;
  }

  get signal() {
    return this.controller.signal;
  }

  drop() {
    this.controller.abort();
    this.controller = new AbortController();
    if (this.pass) {
      this.pass = null;
      this.changed();
    }
  }

  async allow(prompt: Prompt, ask: Ask) {
    const signal = this.signal;
    const pass = await ask({ ...prompt, signal });
    if (!pass || signal.aborted || prompt.explainOnly || !covers(pass, prompt, prompt.columns)) return false;
    this.pass = pass;
    this.changed();
    return true;
  }

  async write<T>(options: {
    subject: Subject | null;
    edit: Edit;
    normal: () => Promise<T | null>;
    apply: (edit: Edit, confirmation: Confirmation, token: string | null) => Promise<T>;
    preview: (edit: Edit, confirmation: Confirmation) => Promise<OwnerMovePreview>;
    confirm: (preview: OwnerMovePreview) => Promise<boolean>;
    ask: Ask;
    bulk?: boolean;
  }): Promise<T | null> {
    const { edit, subject, ask, bulk } = options;
    const columns = edit.kind === "update" ? Object.keys(edit.data) : [];
    // Another save can have moved the record on. A new code then costs less than a conflict.
    const current = edit.kind === "insert" || this.pass?.revision === edit.revision;
    let pass = !bulk && current && subject && covers(this.pass, subject, columns) ? this.pass : null;
    // The local variable alone may cross the owner review. No second save can take it.
    this.drop();
    const signal = this.signal;
    for (;;) {
      const confirmation = pass?.confirmation;
      try {
        if (!confirmation) return await options.normal();
        if (edit.kind !== "insert" && pass?.revision !== edit.revision) {
          throw { kind: "row-stale", i18n_key: "record-changed-after-load" };
        }
        if (edit.kind !== "update") return await options.apply(edit, confirmation, null);
        return await saveWithReview({
          save: token => options.apply(edit, confirmation, token),
          preview: () => options.preview(edit, confirmation),
          confirm: async preview => !signal.aborted && await options.confirm(preview) && !signal.aborted,
        });
      } catch (error) {
        const failure = parseRecordCommandError(error);
        const stale = failure?.kind === "protection-stale" && !!pass;
        const record = stale ? pass?.record : failure?.kind === "record-protected" ? failure.record : null;
        if (!record || signal.aborted) throw error;
        // A posting reached another record. Its confirmation cannot authorize this write.
        const same = subject && matchesRefusal(subject.record, record);
        const confirmed = !!pass && !stale;
        const explainOnly = bulk || !same || confirmed;
        pass = await ask({ record: same ? subject.record : record, kind: same ? edit.kind : "update",
          columns: same && !confirmed ? columns : [], refused: true, stale, explainOnly, signal });
        if (!pass || explainOnly || signal.aborted || !subject || !covers(pass, subject, columns, true)) return null;
      }
    }
  }
}
