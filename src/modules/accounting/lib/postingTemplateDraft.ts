import type { EditorTemplate } from "./postingTemplateEditor.ts";

/** Unsubscribe on close, source change or unmount, even when the read cannot be aborted. */
export function watchTemplateCopy(
  read: Promise<EditorTemplate | null>,
  finish: (result: { copy: EditorTemplate | null } | { error: unknown }) => void,
) {
  let cancelled = false;
  void read.then(
    copy => { if (!cancelled) finish({ copy }); },
    error => { if (!cancelled) finish({ error }); },
  );
  return () => { cancelled = true; };
}

export function postingTemplateEdited(initial: EditorTemplate, current: EditorTemplate): boolean {
  return initial !== current && JSON.stringify(initial) !== JSON.stringify(current);
}

export function postingInputChanges(initialDate: string, document: string, date: string, values: Record<string, string>) {
  // The number and date survive choosing a different template, unlike its inputs.
  const inputs = Object.values(values).some((value) => value !== "");
  return { switching: inputs, closing: inputs || document !== "" || date !== initialDate };
}
