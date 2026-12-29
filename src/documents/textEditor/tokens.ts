import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import type { TextTemplateTag } from "../api";
import { pathSegments } from "../lib/invoiceHydration";

class FieldToken extends WidgetType {
  constructor(readonly label: string, readonly syntax: string, readonly style: string) {
    super();
  }
  eq(other: FieldToken) {
    return this.label === other.label && this.syntax === other.syntax && this.style === other.style;
  }
  toDOM(view: EditorView) {
    const node = document.createElement("span");
    node.textContent = this.label;
    node.className = "cm-tt-token " + this.style;
    node.title = this.syntax;
    node.onclick = () => {
      const anchor = view.posAtDOM(node);
      const head = anchor + this.syntax.length;
      if (view.state.sliceDoc(anchor, head) !== this.syntax) return;
      view.dispatch({ selection: { anchor, head } });
      view.focus();
    };
    return node;
  }
}

export const tokenEffect = StateEffect.define<{ tags: TextTemplateTag[]; visual: boolean; warnings: Set<number> }>();

export const decorations = StateField.define<{ marks: DecorationSet; tokens: DecorationSet }>({
  create: () => ({ marks: Decoration.none, tokens: Decoration.none }),
  update(value, transaction) {
    if (transaction.docChanged) {
      // Retain untouched tokens while waiting for the authoritative parser.
      const tokens = value.tokens.update({
        filter: (from, to) => !transaction.changes.touchesRange(from + 1, to - 1),
      });
      return { marks: Decoration.none, tokens: tokens.map(transaction.changes) };
    }
    const effect = transaction.effects.find(effect => effect.is(tokenEffect));
    if (!effect) return value;
    const { tags, visual, warnings } = effect.value;
    const marks = [];
    const tokens = [];
    const doc = transaction.state.doc;
    let firstList: number | undefined;
    let depth = 0;
    for (const tag of tags) {
      if (tag.from < 0 || tag.to > doc.length || tag.to <= tag.from) continue;
      const style = tag.kind === "field" ? (tag.link ? "cm-tt-link" : "cm-tt-field") : "cm-tt-section";
      const className = style + (warnings.has(tag.from) ? " cm-tt-long" : "");
      const syntax = doc.sliceString(tag.from, tag.to);
      if (visual && !syntax.includes("\n")) {
        const name = pathSegments(tag.relative).slice(-2).join(" › ");
        const width = /:\s*(\d+)\s*}}$/.exec(syntax)?.[1];
        const label = tag.kind === "open" ? "↻ " + name : tag.kind === "close" ? "↳ " + name : name + (width ? ":" + width : "");
        tokens.push(Decoration.replace({ widget: new FieldToken(label, syntax, className) }).range(tag.from, tag.to));
      } else {
        marks.push(Decoration.mark({ class: className }).range(tag.from, tag.to));
      }
      if (tag.kind === "open" && depth++ === 0) firstList = doc.lineAt(tag.from).number;
      if (tag.kind === "close" && --depth === 0 && firstList !== undefined) {
        const last = doc.lineAt(tag.to).number;
        for (let n = firstList; n <= last; n++) marks.push(Decoration.line({ class: "cm-tt-list" }).range(doc.line(n).from));
      }
    }
    return { marks: Decoration.set(marks, true), tokens: Decoration.set(tokens, true) };
  },
  provide: field => [
    EditorView.decorations.from(field, state => state.marks),
    EditorView.decorations.from(field, state => state.tokens),
    EditorView.atomicRanges.of(view => view.state.field(field).tokens),
  ],
});
