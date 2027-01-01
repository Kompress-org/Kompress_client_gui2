import { translateRefusal } from "@/i18n";
import { invoke } from "@/shared/api/transport";
import type { Answers, Finding } from "./model";
import { End, resolvedOutcome, type Outcome } from "./outcome";

export type AnswerTarget = { profile_name: string; channel: string; id: string };
export const answersApi = {
  read: (target: AnswerTarget) => invoke<Answers>("einvoicing_get_answers", { target }),
  record: (target: AnswerTarget, view: Answers, finding: Finding) =>
    invoke<Answers>("einvoicing_resolve_answer", { target, answerToken: view.answer_token, finding }),
};

export const Work = { None: "", Reading: "reading", Sending: "sending" } as const;
export type Work = typeof Work[keyof typeof Work];
export type ExchangeState = { view?: Answers; work: Work; error: string };

/** Nothing may be confirmed from a state nobody could read again. */
const locked = (view?: Answers): Answers | undefined => view && { ...view, allowed: [], can_resolve: false };

/**
 * The answers of one document at its postman. One question or one write at a time.
 * A write goes out once. When its reply is lost, the state is read and never sent again.
 */
export function createExchange(target: AnswerTarget, update: (view: Answers) => void, api = answersApi) {
  let state: ExchangeState = { work: Work.None, error: "" };
  let open = true;
  // A page closed and opened again must not take the reply of its earlier question.
  let sequence = 0;
  const listeners = new Set<() => void>();
  function set(change: Partial<ExchangeState>) {
    state = { ...state, ...change };
    listeners.forEach(listener => listener());
  }
  function take(view: Answers, error = "") {
    set({ view, error });
    update(view);
  }

  async function ask() {
    const request = ++sequence;
    set({ work: Work.Reading, error: "" });
    try {
      const view = await api.read(target);
      if (open && sequence === request) take(view);
    } catch (cause) {
      if (open && sequence === request) set({ view: locked(state.view), error: translateRefusal(cause) });
    } finally {
      if (sequence === request) set({ work: Work.None });
    }
  }
  /** Whoever asks while a question is on its way waits for that one. */
  let asking = Promise.resolve();
  function read(): Promise<void> {
    if (!state.work) asking = ask();
    return asking;
  }

  /** What a person found out about a message whose result is not known. */
  async function record(finding: Finding): Promise<Outcome | undefined> {
    const before = state.view;
    if (state.work || !before) return undefined;
    const request = ++sequence;
    const here = () => open && sequence === request;
    set({ work: Work.Sending, error: "" });
    try {
      const after = await api.record(target, before, finding);
      if (!here()) return undefined;
      take(after);
      return resolvedOutcome(before, after) ?? { end: End.Changed };
    } catch (cause) {
      if (!here()) return undefined;
      const error = translateRefusal(cause);
      try {
        const after = await api.read(target);
        if (!here()) return undefined;
        const found = resolvedOutcome(before, after);
        take(after, found ? "" : error);
        return found;
      } catch {
        if (here()) set({ view: locked(before), error });
        return { end: End.Unknown };
      }
    } finally {
      if (sequence === request) set({ work: Work.None });
    }
  }

  return {
    current: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    read,
    record,
    open() { open = true; },
    close() {
      open = false;
      sequence++;
      state = { ...state, work: Work.None };
    },
  };
}
export type Exchange = ReturnType<typeof createExchange>;
