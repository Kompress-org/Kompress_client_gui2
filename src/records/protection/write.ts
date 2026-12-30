import { parseRecordCommandError } from "../lib/recordCommandError.ts";
import { saveWithReview, type OwnerMovePreview } from "../lib/ownerMoves.ts";
import { covers, sameRecord, type Confirmation, type Edit, type Pass, type Subject } from "./model.ts";

export type Prompt = Subject & { columns: string[]; explainOnly?: boolean; stale?: boolean; signal?: AbortSignal };
export type Ask = (prompt: Prompt) => Promise<Pass | null>;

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
    let pass = !bulk && subject && covers(this.pass, subject, columns) ? this.pass : null;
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
        const other = !subject || !sameRecord(subject.record, record);
        const explainOnly = bulk || other || (!!pass && !stale);
        pass = await ask({ record, kind: edit.kind, columns: other ? [] : columns, stale, explainOnly, signal });
        if (!pass || explainOnly || signal.aborted || !subject || !covers(pass, subject, columns)) return null;
      }
    }
  }
}
