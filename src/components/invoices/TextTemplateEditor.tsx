import { useEffect, useId, useRef, useState } from "react";
import { Compartment, EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { Decoration, EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers, type DecorationSet } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { acceptCompletion, autocompletion, completionKeymap, startCompletion, type Completion, type CompletionSource } from "@codemirror/autocomplete";
import { setDiagnostics } from "@codemirror/lint";
import { ChevronDown } from "lucide-react";
import { api, type TextTemplateOutline, type TextTemplatePreviewSegment, type TextTemplateTag } from "@/api/tauri";
import { translate as tr } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Props = {
  value: string;
  onChange(value: string): void;
  tables: Array<{ name: string; columns: Array<{ name: string; fieldType: string }> }>;
  profile: string;
  onFieldsChange(fields: string[]): void;
  onSampleChange(json: string): void;
  disabled?: boolean;
};

const fieldColor = "color-mix(in srgb, var(--primary) 65%, var(--foreground))";
const linkColor = "color-mix(in srgb, var(--syntax-string, var(--chart-2, var(--primary))) 65%, var(--foreground))";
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
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--muted) 40%, transparent)" },
  "&.cm-focused": { outline: "none" },
  ".cm-content ::selection": { backgroundColor: "var(--primary)", color: "var(--primary-foreground)" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
  ".cm-tooltip": { backgroundColor: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--primary-surface)", color: "var(--foreground)", boxShadow: "inset 3px 0 0 var(--primary)", fontWeight: "600" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "var(--accent)", outline: "1px solid var(--primary)" },
  ".cm-tt-field": { color: fieldColor },
  ".cm-tt-link": { color: linkColor },
  ".cm-tt-section": { color: "var(--muted-foreground)", fontWeight: "600" },
  ".cm-tt-list": { boxShadow: "inset 2px 0 0 var(--border)" },
  ".cm-lintRange-error": { backgroundImage: "none", textDecoration: "underline wavy var(--destructive, red)", textUnderlineOffset: "3px" },
  ".cm-tooltip-lint": { display: "none" },
});

export function TextTemplateEditor(props: Props) {
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const outlineRef = useRef<TextTemplateOutline>({ tags: [], fields: [], problem: null });
  const rowCache = useRef(new Map<string, Promise<Record<string, unknown>>>());
  const [editable] = useState(() => new Compartment());
  const [listRows, setListRows] = useState(2);
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [linkedTables, setLinkedTables] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ segments: TextTemplatePreviewSegment[]; tags: TextTemplateTag[]; source: string }>({ segments: [], tags: [], source: "" });
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    let disposed = false;
    // Placeholders are written with spaces inside the braces: {{ name }}, {{ #list }}, {{ /list }}.
    const completion: CompletionSource = (context) => {
      const match = context.matchBefore(/\{\{\s*[#/]?\s*[^{}\s]*/);
      if (!match) return null;
      const [, , mode = "", , partial = ""] = /^\{\{(\s*)([#/]?)(\s*)([^{}\s]*)$/.exec(match.text) ?? [];
      const inner = match.from + 2;
      const from = match.to - partial.length;
      const stack: string[] = [];
      for (const tag of outlineRef.current.tags) {
        if (tag.to > match.from) break;
        if (tag.kind === "open") stack.push(tag.relative);
        if (tag.kind === "close") stack.pop();
      }
      const scope = stack.join("\u0000");
      const fields = new Set<string>();
      const lists = new Set<string>();
      const seen: string[] = [];
      for (const tag of outlineRef.current.tags) {
        if (tag.kind === "close") { seen.pop(); continue; }
        if (seen.join("\u0000") === scope) {
          if (tag.kind === "field") fields.add(tag.relative);
          if (tag.kind === "open") lists.add(tag.relative);
        }
        if (tag.kind === "open") seen.push(tag.relative);
      }
      const option = (label: string, path: string, detail: string, kind: "field" | "open" | "close" | "continue"): Completion => ({
        label, detail, type: "variable",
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
      if (mode === "/") options = stack.length ? [option(stack[stack.length - 1], stack[stack.length - 1], "", "close")] : [];
      else if (mode === "#") options = [...lists].map((name) => option(name, name, tr("text-template-lines"), "open"));
      else {
        const table = latest.current.tables.find((table) => partial.startsWith(`${table.name}.`));
        if (table) return { from: from + table.name.length + 1, options: table.columns.map((column) => option(column.name, `${table.name}.${column.name}`, "⇄", "field")) };
        options = [...fields].map((name) => option(name, name, "✎", "field"));
        options.push(...latest.current.tables.map((table) => option(`${table.name}.`, `${table.name}.`, "⇄", "continue")), option("#", "#", "list", "continue"));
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
          keymap.of([{ key: "Tab", run: acceptCompletion }, ...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          editable.of([EditorState.readOnly.of(Boolean(latest.current.disabled)), EditorView.editable.of(!latest.current.disabled)]),
          EditorView.contentAttributes.of({ "aria-label": tr("text-template-editor"), spellcheck: "false" }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            if (!update.transactions.every((transaction) => transaction.annotation(Transaction.userEvent) === "external")) {
              latest.current.onChange(update.state.doc.toString());
              if (/\{\{\s*[#/]?\s*$/.test(update.state.sliceDoc(0, update.state.selection.main.head))) queueMicrotask(() => { if (!disposed) startCompletion(view); });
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
        const outline = await api.textTemplateOutline(props.value, props.tables.map((table) => ({ name: table.name, columns: table.columns.map((column) => column.name) })));
        if (cancelled) return;
        outlineRef.current = outline;
        const view = viewRef.current;
        if (view && view.state.doc.toString() === props.value) {
          view.dispatch({ effects: outlineEffect.of(outline) });
          // An empty editor is not a mistake yet.
          const problem = props.value.trim() ? outline.problem : null;
          view.dispatch(setDiagnostics(view.state, problem ? [{ from: Math.max(0, Math.min(problem.from, view.state.doc.length)), to: Math.max(0, Math.min(problem.to, view.state.doc.length)), severity: "error", message: problem.message }] : []));
        }
        const tables = [...new Set(outline.tags.flatMap((tag) => tag.link ? [tag.link.table] : []))];
        setLinkedTables(tables);
        if (outline.problem) return;
        latest.current.onFieldsChange(outline.fields);
        const rows = await Promise.all(tables.map(async (table) => {
          const position = positions[table] ?? 1;
          const key = JSON.stringify([props.profile, table, position]);
          let row = rowCache.current.get(key);
          if (!row) {
            row = api.getRecordAtPosition(props.profile, table, position).then((response) => response?.row?.data ?? response?.data ?? {}).catch(() => ({}));
            rowCache.current.set(key, row);
          }
          return [table, await row] as const;
        }));
        if (cancelled) return;
        const json = await api.textTemplateSample(props.value, listRows, Object.fromEntries(rows));
        if (cancelled) return;
        latest.current.onSampleChange(json);
        const segments = await api.textTemplatePreview(props.value, json);
        if (cancelled) return;
        setPreview({ segments, tags: outline.tags, source: props.value });
        setStale(false);
      })().catch(() => { if (!cancelled) setStale(true); });
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [props.value, props.tables, props.profile, listRows, positions]);

  return (
    <div className="grid min-w-0 gap-0 overflow-hidden rounded-md border md:grid-cols-2">
      <div ref={host} className="min-w-0 overflow-hidden" />
      <div className="relative min-w-0 border-t md:border-l md:border-t-0">
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" className="absolute right-1 top-1 z-10" aria-label={tr("text-template-sample")} disabled={props.disabled}><ChevronDown /></Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-56 space-y-3">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span>{tr("text-template-lines")}</span>
              <div className="flex gap-1">{[0, 1, 2, 3].map((count) => <Button key={count} type="button" size="icon-sm" variant={listRows === count ? "secondary" : "ghost"} aria-pressed={listRows === count} onClick={() => setListRows(count)}>{count}</Button>)}</div>
            </div>
            {linkedTables.map((table, index) => (
              <div key={table} className="flex items-center justify-between gap-2 text-sm">
                <label htmlFor={`${id}-${index}`}>{table} · {tr("text-template-row")}</label>
                <Input id={`${id}-${index}`} type="number" min={1} step={1} className="w-20" value={positions[table] ?? 1} onChange={(event) => { const value = Number(event.target.value); if (Number.isSafeInteger(value) && value >= 1) setPositions((current) => ({ ...current, [table]: value })); }} />
              </div>
            ))}
          </PopoverContent>
        </Popover>
        <pre className={`min-h-72 max-h-[36rem] overflow-auto whitespace-pre-wrap break-words p-3 pr-10 font-mono text-base ${stale ? "opacity-50" : ""}`}>
          {preview.segments.map((segment, index) => {
            const field = segment.field;
            if (!field) return segment.text;
            const link = preview.tags.find((tag) => tag.from === field.from)?.link;
            return <span key={index} className={`cursor-pointer ${field.missing ? "rounded bg-muted px-1 text-sm text-muted-foreground" : ""}`} style={field.missing ? undefined : { color: link ? linkColor : fieldColor }} title={link ? tr("text-template-from-link", link) : tr("text-template-field", { path: field.path })} onClick={() => {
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
