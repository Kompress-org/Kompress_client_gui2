import { useEffect, useRef, useState } from "react";
import { Compartment, EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { Decoration, EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers, type DecorationSet } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { acceptCompletion, autocompletion, completionKeymap, completionStatus, startCompletion, type Completion, type CompletionSource } from "@codemirror/autocomplete";
import { setDiagnostics } from "@codemirror/lint";
import { documentsApi, type TextTemplateAttachment, type TextTemplateOutline, type TextTemplatePreviewSegment, type TextTemplateTag } from "@/documents/api";
import { attachableField, linkedParentPath, parentScope, startTables, textColumnCompletion, textSourceRoute, type TextSourceTable } from "@/documents/lib/invoiceHydration";
import { recordsApi } from "@/records/api";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { translate as tr } from "@/i18n";

// Matches an open single-line placeholder up to the cursor, stopping before
// braces, `:width`, or a line break so spaces inside column names still complete.
const OPEN_PLACEHOLDER = /\{\{[ \t]*([#/]?)[ \t]*([^{}:\r\n]*)$/;

type Props = {
  value: string;
  onChange(value: string): void;
  tables: TextSourceTable[];
  attachment?: TextTemplateAttachment;
  profile: string;
  onFieldsChange(fields: string[]): void;
  onSampleChange(json: string): void;
  listRows: Record<string, number>;
  positions: Record<string, number>;
  values: Record<string, string>;
  onOutline(outline: TextTemplateOutline): void;
  disabled?: boolean;
};

const outlineEffect = StateEffect.define<TextTemplateOutline>();
const decorations = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    value = value.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (!effect.is(outlineEffect)) continue;
      const ranges = [];
      const stack: TextTemplateTag[] = [];
      const lines = new Set<number>();
      const addLines = (from: number, to: number) => {
        for (let number = transaction.state.doc.lineAt(from).number; number <= transaction.state.doc.lineAt(to).number; number++) {
          lines.add(transaction.state.doc.line(number).from);
        }
      };
      for (const tag of effect.value.tags) {
        if (tag.from < 0 || tag.to > transaction.state.doc.length || tag.to <= tag.from) continue;
        ranges.push(Decoration.mark({ class: tag.kind === "field" ? (tag.link ? "cm-tt-link" : "cm-tt-field") : "cm-tt-section" }).range(tag.from, tag.to));
        if (tag.kind === "open") stack.push(tag);
        if (tag.kind === "close") {
          const open = stack.pop();
          if (open) addLines(open.from, tag.to);
        }
      }
      for (const open of stack) addLines(open.from, transaction.state.doc.length);
      for (const from of lines) ranges.push(Decoration.line({ class: "cm-tt-list" }).range(from));
      value = Decoration.set(ranges, true);
    }
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const theme = EditorView.theme({
  "&": { backgroundColor: "var(--background)", color: "var(--foreground)", fontSize: "1rem", minHeight: "18rem" },
  ".cm-content": { fontFamily: "var(--font-mono, monospace)", padding: "12px 0", caretColor: "var(--foreground)", minHeight: "18rem" },
  ".cm-scroller": { overflow: "auto" },
  ".cm-gutters": { backgroundColor: "var(--muted)", color: "var(--muted-foreground)", border: "none" },
  ".cm-activeLine": { backgroundColor: "var(--cursorline)" },
  "&.cm-focused": { outline: "none" },
  ".cm-content ::selection": { backgroundColor: "var(--selection)", color: "var(--selection-foreground)" },
  ".cm-cursor": { borderLeftColor: "var(--ring)" },
  ".cm-tooltip": { backgroundColor: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--accent)", color: "var(--accent-foreground)", fontWeight: "600" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "var(--selection)" },
  ".cm-tt-field": { color: "var(--syntax-function)" },
  ".cm-tt-link": { color: "var(--syntax-string)" },
  ".cm-tt-section": { color: "var(--muted-foreground)", fontWeight: "600" },
  ".cm-tt-list": { boxShadow: "inset 2px 0 0 var(--border)" },
  ".cm-lintRange-error": { backgroundImage: "none", textDecoration: "underline wavy var(--destructive-text)", textUnderlineOffset: "3px" },
  ".cm-tooltip-lint": { display: "none" },
});

export function TextTemplateEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const outlineRef = useRef<TextTemplateOutline>({ tags: [], fields: [], problem: null });
  const rowCache = useRef(new Map<string, Promise<Record<string, unknown>>>());
  const [editable] = useState(() => new Compartment());
  const [preview, setPreview] = useState<{ segments: TextTemplatePreviewSegment[]; tags: TextTemplateTag[]; source: string }>({ segments: [], tags: [], source: "" });
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    let disposed = false;
    // Placeholders are written with spaces inside the braces: {{ name }}, {{ #list }}, {{ /list }}.
    const completion: CompletionSource = (context) => {
      const match = context.matchBefore(OPEN_PLACEHOLDER);
      if (!match) return null;
      const [, mode = "", partial = ""] = OPEN_PLACEHOLDER.exec(match.text) ?? [];
      const inner = match.from + 2;
      const from = match.to - partial.length;
      const stack: string[] = [];
      let list = "";
      for (const tag of outlineRef.current.tags) {
        if (tag.to > match.from) break;
        if (tag.kind === "open") { stack.push(tag.relative); list = tag.path; }
        if (tag.kind === "close") { stack.pop(); list = parentScope(list) ?? ""; }
      }
      const scope = stack.join("\u0000");
      const { tables, profile, attachment } = latest.current;
      const start = startTables(tables, profile, attachment, list);
      const fields = new Set<string>();
      const lists = new Set<string>();
      const seen: string[] = [];
      for (const tag of outlineRef.current.tags) {
        if (tag.kind === "close") { seen.pop(); continue; }
        if (seen.join("\u0000") === scope) {
          if (tag.kind === "field" && (!attachment || attachableField(tables, profile, start, tag.relative))) fields.add(tag.relative);
          if (tag.kind === "open") lists.add(tag.relative);
        }
        if (tag.kind === "open") seen.push(tag.relative);
      }
      // Each kind gets its own group and icon, so a table never looks like a column or a field.
      const groups = {
        field: { section: { name: tr("text-template-kind-fields"), rank: 1 }, type: "variable" },
        list: { section: { name: tr("text-template-kind-lists"), rank: 2 }, type: "keyword" },
        table: { section: { name: tr("text-template-kind-tables"), rank: 0 }, type: "class" },
        column: { section: { name: tr("text-template-kind-columns"), rank: 0 }, type: "property" },
      };
      const option = (label: string, path: string, detail: string, kind: "field" | "open" | "close" | "continue", group: keyof typeof groups): Completion => ({
        label, detail, ...groups[group],
        apply(view, _completion, _start, end) {
          const closing = /^\s*\}\}/.exec(view.state.sliceDoc(end, end + 64))?.[0].length ?? 0;
          const insert = kind === "open" ? ` #${path} }}\n\n{{ /${path} }}`
            : kind === "close" ? ` /${path} }}`
            : kind === "continue" ? ` ${path}`
            : ` ${path} }}`;
          const cursor = kind === "open" ? ` #${path} }}\n`.length : insert.length;
          view.dispatch({ changes: { from: inner, to: kind === "continue" ? end : end + closing, insert }, selection: { anchor: inner + cursor }, userEvent: "input.complete" });
          if (kind === "continue") queueMicrotask(() => { if (!disposed) startCompletion(view); });
        },
      });
      let options: Completion[];
      if (mode === "/") {
        if (/\s/.test(partial)) return null;
        options = stack.length ? [option(stack[stack.length - 1], stack[stack.length - 1], "", "close", "list")] : [];
      } else if (mode === "#") {
        if (/\s/.test(partial)) return null;
        options = [...lists].map((name) => option(name, name, "", "open", "list"));
      } else {
        const source = textColumnCompletion(tables, partial, start);
        if (source) {
          options = source.columns.map(({ name, path, target }) => option(name, path, target, target ? "continue" : "field", "column"));
          return { from: from + source.prefix.length + 1, options };
        }
        if (/\s/.test(partial)) return null;
        options = [...fields].map((name) => option(name, name, "", "field", "field"));
        options.push(...start.map((table) => option(`${table.name}.`, `${table.name}.`, "", "continue", "table")), option("#", "#", "", "continue", "list"));
      }
      return { from, options };
    };
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          lineNumbers(), history(), drawSelection(), highlightActiveLine(), theme, decorations,
          autocompletion({ override: [completion] }),
          // Tab only accepts a suggestion; otherwise it does nothing.
          keymap.of([{ key: "Tab", run: (view) => acceptCompletion(view) || true }, ...completionKeymap, ...defaultKeymap, ...historyKeymap]),
          editable.of([EditorState.readOnly.of(Boolean(latest.current.disabled)), EditorView.editable.of(!latest.current.disabled)]),
          EditorView.contentAttributes.of({ "aria-label": tr("text-template-editor"), spellcheck: "false" }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            if (!update.transactions.every((transaction) => transaction.annotation(Transaction.userEvent) === "external")) {
              latest.current.onChange(update.state.doc.toString());
              // Inside an open {{ … the suggestions follow typing and deleting alike.
              const head = update.state.selection.main.head;
              if (completionStatus(update.state) === null && OPEN_PLACEHOLDER.test(update.state.sliceDoc(Math.max(0, head - 256), head))) queueMicrotask(() => { if (!disposed) startCompletion(view); });
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => { disposed = true; viewRef.current = null; view.destroy(); };
  }, [editable]);

  useEffect(() => {
    const view = viewRef.current;
    if (view && view.state.doc.toString() !== props.value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: props.value }, annotations: [Transaction.userEvent.of("external"), Transaction.addToHistory.of(false)] });
    }
  }, [props.value]);
  useEffect(() => {
    viewRef.current?.dispatch({ effects: editable.reconfigure([EditorState.readOnly.of(Boolean(props.disabled)), EditorView.editable.of(!props.disabled)]) });
  }, [props.disabled, editable]);

  useEffect(() => {
    let cancelled = false;
    setStale(true);
    const timer = setTimeout(() => {
      void (async () => {
        const outline = await documentsApi.textTemplateOutline(props.value, startTables(props.tables, props.profile).map((table) => ({ name: table.name, columns: table.columns.map((column) => column.name) })));
        if (cancelled) return;
        const routes = new Map<string, Array<{ column: string; target: TextSourceTable }>>();
        for (const tag of outline.tags) {
          if (tag.kind !== "field" || tag.link) continue;
          const route = textSourceRoute(props.tables, tag.relative);
          if (!route) continue;
          if (route.kind === "invalid") {
            outline.problem ??= { from: tag.from, to: tag.to, message: tr("text-template-invalid-link", { path: tag.relative }) };
            break;
          }
          tag.link = { table: route.table, column: route.column };
          routes.set(tag.path, route.steps);
        }
        outlineRef.current = outline;
        const view = viewRef.current;
        if (view && view.state.doc.toString() === props.value) {
          view.dispatch({ effects: outlineEffect.of(outline) });
          // An empty editor is not a mistake yet.
          const problem = props.value.trim() ? outline.problem : null;
          view.dispatch(setDiagnostics(view.state, problem ? [{ from: Math.max(0, Math.min(problem.from, view.state.doc.length)), to: Math.max(0, Math.min(problem.to, view.state.doc.length)), severity: "error", message: problem.message }] : []));
        }
        const tables = [...new Set(outline.tags.flatMap((tag) => tag.link ? [tag.link.table] : []))];
        latest.current.onOutline(outline);
        if (outline.problem) return;
        latest.current.onFieldsChange(outline.fields);
        const readSample = (table: string, profile: string, id?: string) => {
          const position = props.positions[table] ?? 1;
          const key = JSON.stringify([profile, table, id ?? position]);
          let row = rowCache.current.get(key);
          if (!row) {
            const request = id ? recordsApi.getRecord(profile, table, id) : recordsApi.getRecordAtPosition(profile, table, position);
            row = request.then((response) => response?.row?.data ?? response?.data ?? {}).catch(() => ({}));
            rowCache.current.set(key, row);
          }
          return row;
        };
        const rows = new Map<string, Record<string, unknown>>();
        await Promise.all(tables.map(async (table) => {
          const profile = props.tables.find((source) => source.name === table && !source.linkOnly)?.profileName ?? props.profile;
          rows.set(table, await readSample(table, profile));
        }));
        for (const tag of outline.tags) {
          const steps = routes.get(tag.path);
          if (!steps || !tag.link || rows.has(tag.path)) continue;
          let row = rows.get(tag.link.table)!;
          for (const { column, target } of steps) {
            if (cancelled) return;
            const id = normalizeRecordId(row[column]);
            if (!id) { row = {}; break; }
            row = await readSample(target.name, target.profileName ?? props.profile, id);
          }
          rows.set(tag.path, { [tag.link.column]: row[tag.link.column] ?? null });
        }
        if (cancelled) return;
        const json = await documentsApi.textTemplateSample(props.value, props.listRows, Object.fromEntries(rows));
        if (cancelled) return;
        const sample = JSON.parse(json);
        for (const [path, value] of Object.entries(props.values)) {
          const parts = path.split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
          let schema = "";
          let linked = false;
          let target = sample;
          for (const part of parts) {
            schema += Array.isArray(target) ? "[]" : `${schema ? "." : ""}${part}`;
            if (outline.tags.some((tag) => linkedParentPath(tag) === schema)) linked = true;
            target = target && Object.prototype.hasOwnProperty.call(target, part) ? target[part] : undefined;
          }
          if (linked) continue;
          target = sample;
          for (const part of parts.slice(0, -1)) {
            target = target && Object.prototype.hasOwnProperty.call(target, part) ? target[part] : undefined;
          }
          const key = parts[parts.length - 1];
          if (target && Object.prototype.hasOwnProperty.call(target, key) && typeof target[key] === "string") target[key] = value;
        }
        const sampleJson = JSON.stringify(sample, null, 2);
        latest.current.onSampleChange(sampleJson);
        const segments = await documentsApi.textTemplatePreview(props.value, sampleJson);
        if (cancelled) return;
        setPreview({ segments, tags: outline.tags, source: props.value });
        setStale(false);
      })().catch(() => { if (!cancelled) setStale(true); });
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [props.value, props.tables, props.profile, props.listRows, props.positions, props.values]);

  return (
    <div className="grid min-w-0 gap-0 overflow-hidden rounded-md border">
      <div ref={host} className="min-w-0 overflow-hidden" />
      <div className="relative min-w-0 border-t">
        <pre className={`min-h-72 max-h-[36rem] overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-base ${stale ? "opacity-50" : ""}`}>
          {preview.segments.map((segment, index) => {
            const field = segment.field;
            if (!field) return segment.text;
            const link = preview.tags.find((tag) => tag.from === field.from)?.link;
            return <span key={index} className={`cursor-pointer ${field.missing ? "rounded bg-muted px-1 text-sm text-muted-foreground" : ""}`} style={field.missing ? undefined : { color: link ? "var(--syntax-string)" : "var(--syntax-function)" }} title={link ? tr("text-template-from-link", link) : tr("text-template-field", { path: field.path })} onClick={() => {
              const view = viewRef.current;
              if (!view || view.state.doc.toString() !== preview.source) return;
              view.dispatch({ selection: { anchor: field.from, head: field.to }, effects: EditorView.scrollIntoView(field.from) });
              view.focus();
            }}>{field.missing ? field.path : segment.text}</span>;
          })}
        </pre>
      </div>
    </div>
  );
}
