import type { EditorTemplate } from "./postingTemplateEditor.ts";

export function postingTemplateEdited(initial: EditorTemplate, current: EditorTemplate): boolean {
  return initial !== current && JSON.stringify(initial) !== JSON.stringify(current);
}

export function postingInputChanges(initialDate: string, document: string, date: string, values: Record<string, string>) {
  // The number and date survive choosing a different template, unlike its inputs.
  const inputs = Object.values(values).some((value) => value !== "");
  return { switching: inputs, closing: inputs || document !== "" || date !== initialDate };
}
