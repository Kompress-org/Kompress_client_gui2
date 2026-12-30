import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, isolateHistory, redo, undo } from "@codemirror/commands";
import { acceptCompletion, autocompletion, completionKeymap, completionStatus, startCompletion, type Completion, type CompletionSource } from "@codemirror/autocomplete";
import { setDiagnostics } from "@codemirror/lint";
import { Redo2, Undo2 } from "lucide-react";
import { documentsApi, type TextPdfLayout, type TextTemplateAttachment, type TextTemplateOutline, type TextTemplatePreviewSegment, type TextTemplateTag } from "@/documents/api";
import { parentScope, startTable, startTables, textColumnCompletion, textSourceRoute, type TextSourceTable } from "@/documents/lib/invoiceHydration";
import { recordsApi } from "@/records/api";
import { normalizeRecordId } from "@/records/lib/openExactRecord";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { TextPdfPreview, TextPdfSettings } from "./TextPdfLayoutEditor";
import { FieldPicker } from "../textEditor/FieldPicker";
import { fieldInsertion, scopeAt, sourcesAt } from "../textEditor/fields";
import { editExampleValues, exampleRowsReader, recordPreviewReader } from "../textEditor/recordPreview";
import { decorations, tokenEffect } from "../textEditor/tokens";
import { pageFit, validLayout } from "../textEditor/pageFit";

// Matches an open single-line placeholder up to the cursor, stopping before
// braces, `:width`, or a line break so spaces inside column names still complete.
const OPEN_PLACEHOLDER = /\{\{[ \t]*([#/]?)[ \t]*([^{}:\r\n]*)$/;

type Props = {
  value: string;
  onChange(value: string): void;
  tables: TextSourceTable[];
  attachment?: TextTemplateAttachment;
  profile: string;
  rootTable?: string;
  initialRecordId?: string;
  sampleOnly?: boolean;
  allowMapping?: boolean;
  onPreviewRecordChange?(selected: boolean): void;
  layout: TextPdfLayout;
  onLayoutChange(update: (layout: TextPdfLayout) => TextPdfLayout): void;
  onFieldsChange(fields: string[]): void;
  onSampleChange(json: string): void;
  listRows: Record<string, number>;
  positions: Record<string, number>;
  values: Record<string, string>;
  onOutline(outline: TextTemplateOutline): void;
  disabled?: boolean;
};

type SelectedRecord = { profile: string; table: string; owner?: string; id: string };
type Preview = { segments: TextTemplatePreviewSegment[]; text: string; placeholders: boolean; label?: string };
const EMPTY_TAGS: TextTemplateTag[] = [];

const theme = EditorView.theme({
  "&": { backgroundColor: "var(--background)", color: "var(--foreground)", fontSize: "0.9375rem", height: "100%" },
  ".cm-content": { fontFamily: "var(--font-mono, monospace)", padding: "12px 0", caretColor: "var(--foreground)", minHeight: "100%" },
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
  ".cm-tt-token": { display: "inline-block", background: "var(--muted)", borderRadius: "0.25rem", padding: "0 0.3rem", cursor: "pointer", fontSize: "0.9em" },
  ".cm-tt-long": { textDecoration: "underline wavy var(--warning-text)", textUnderlineOffset: "3px" },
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
  const [editable] = useState(() => new Compartment());
  const [visual, setVisual] = useState(true);
  const [setup, setSetup] = useState(false);
  const [picker, setPicker] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [showText, setShowText] = useState(false);
  const [choose, setChoose] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selection, setSelection] = useState<SelectedRecord | undefined>(() => {
    const id = normalizeRecordId(props.initialRecordId);
    const table = props.attachment?.root_table ?? props.rootTable;
    const owner = table && startTable(props.tables, table, props.profile)?.profileName;
    return !props.sampleOnly && id && table ? { profile: props.profile, table, owner, id } : undefined;
  });
  const input = useMemo(() => ({ source: props.value, tables: props.tables, profile: props.profile }),
    [props.value, props.tables, props.profile]);
  const [parsed, setParsed] = useState<{ input: typeof input; outline: TextTemplateOutline }>();
  const outline = parsed?.input === input ? parsed.outline : undefined;
  const tags = outline?.tags ?? EMPTY_TAGS;
  const scope = scopeAt(tags, cursor);
  const rootName = props.sampleOnly ? undefined : props.attachment?.root_table ?? props.rootTable
    ?? tags.find(tag => tag.link && tag.path === tag.relative)?.link?.table;
  const root = rootName ? startTable(props.tables, rootName, props.profile) : undefined;
  const record = selection?.profile === props.profile && selection.table === rootName
    && (!selection.owner || selection.owner === root?.profileName) ? selection : undefined;
  const readRecord = useMemo(() => recordPreviewReader(recordsApi), [props.profile, props.tables, record, revision]);
  const readExamples = useMemo(() => exampleRowsReader(recordsApi, props.positions),
    [props.profile, props.tables, props.positions, record, revision]);
  const attachmentKey = JSON.stringify(props.attachment);
  const request = useMemo(() => ({
    input, outline, record, revision, attachmentKey, values: props.values, positions: props.positions, listRows: props.listRows,
  }), [input, outline, record, revision, attachmentKey, props.values, props.positions, props.listRows]);
  const [response, setResponse] = useState<{ request: typeof request; preview?: Preview; error?: string }>();
  const current = response?.request === request ? response : undefined;
  const preview = current?.preview;
  const links = useMemo(() => new Map(tags.map(tag => [tag.from, tag.link])), [tags]);
  const fit = useMemo(() => preview && validLayout(props.layout)
    ? pageFit(props.layout, preview.text, preview.segments, input.source) : undefined, [preview, props.layout, input]);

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
      const { tables, attachment, rootTable } = latest.current;
      const { start } = sourcesAt(latest.current, outlineRef.current.tags, list);
      const fields = new Set<string>();
      const lists = new Set<string>();
      const seen: string[] = [];
      for (const tag of outlineRef.current.tags) {
        if (tag.kind === "close") { seen.pop(); continue; }
        if (seen.join("\u0000") === scope) {
          if (tag.kind === "field" && (!attachment && !rootTable || start.some(table => table.name === tag.link?.table))) fields.add(tag.relative);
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
          EditorState.lineSeparator.of("\n"), lineNumbers(), history(), drawSelection(), highlightActiveLine(), theme, decorations,
          autocompletion({ override: [completion] }),
          // Tab only accepts a suggestion; otherwise it does nothing.
          keymap.of([{ key: "Tab", run: (view) => acceptCompletion(view) || true }, ...completionKeymap, ...defaultKeymap, ...historyKeymap]),
          editable.of([EditorState.readOnly.of(Boolean(latest.current.disabled)), EditorView.editable.of(!latest.current.disabled)]),
          EditorView.contentAttributes.of({ "aria-label": tr("text-template-editor"), spellcheck: "false" }),
          EditorView.updateListener.of((update) => {
            if (update.selectionSet || update.docChanged) setCursor(update.state.selection.main.from);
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

  useLayoutEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        const { source, profile, tables } = input;
        const outline = await documentsApi.textTemplateOutline(source, startTables(tables, profile).map(table =>
          ({ name: table.name, columns: table.columns.map(column => column.name) })));
        if (cancelled) return;
        for (const tag of outline.tags) {
          if (tag.kind !== "field" || tag.link) continue;
          const route = textSourceRoute(tables, tag.relative, profile);
          if (!route) continue;
          if (route.kind === "invalid") {
            if (latest.current.allowMapping) continue;
            outline.problem ??= { from: tag.from, to: tag.to, message: tr("text-template-invalid-link", { path: tag.relative }) };
            break;
          }
          tag.link = { table: route.table, column: route.column };
        }
        return outline;
      })().catch((cause): TextTemplateOutline => ({
        tags: [], fields: [], problem: { from: 0, to: 0, message: translateError(cause) },
      })).then(outline => {
        if (cancelled || !outline || viewRef.current?.state.doc.toString() !== input.source) return;
        outlineRef.current = outline;
        setParsed({ input, outline });
        latest.current.onOutline(outline);
        latest.current.onFieldsChange(outline.problem ? [] : outline.fields);
      });
    }, 120);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [input]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() !== input.source) return;
    if (outline || !visual) {
      const warnings = new Set(fit?.lines.flatMap(line => line.fields.map(field => field.from)));
      view.dispatch({ effects: tokenEffect.of({ tags, visual, warnings }) });
    }
    const problem = outline?.problem;
    const position = (offset: number) => Math.max(0, Math.min(offset, view.state.doc.length));
    view.dispatch(setDiagnostics(view.state, problem ? [{
      from: position(problem.from), to: position(problem.to), severity: "error", message: problem.message,
    }] : []));
  }, [outline, input, tags, visual, fit]);

  useLayoutEffect(() => {
    if (selection && !record && (props.sampleOnly || rootName || outline && !outline.problem)) setSelection(undefined);
    latest.current.onPreviewRecordChange?.(!!record);
  }, [selection, record, rootName, outline, props.sampleOnly]);

  useLayoutEffect(() => {
    const { input, outline, record, attachmentKey, listRows, values } = request;
    latest.current.onSampleChange("");
    if (!outline || outline.problem) return;
    const controller = new AbortController();
    const { signal } = controller;
    const context = { ...input, outline, signal };
    const timer = setTimeout(() => {
      void (async () => {
        let data;
        let label: string | undefined;
        let placeholders = false;
        if (record) {
          const result = await readRecord(context, record.table, record.id, attachmentKey ? JSON.parse(attachmentKey) : undefined);
          data = result.data;
          label = result.label;
        } else {
          const examples = await readExamples(context);
          signal.throwIfAborted();
          placeholders = examples.placeholders;
          const sample = await documentsApi.textTemplateSample(input.source, listRows, examples.rows);
          data = editExampleValues(JSON.parse(sample), outline.tags, values);
        }
        signal.throwIfAborted();
        const json = JSON.stringify(data, null, 2);
        const segments = await documentsApi.textTemplatePreview(input.source, json);
        if (signal.aborted) return;
        const missing = segments.find(segment => segment.field?.missing);
        if (missing?.field) throw new Error(tr("text-workspace-missing", { path: missing.field.path }));
        setResponse({ request, preview: { segments, text: segments.map(segment => segment.text).join(""), placeholders, label } });
        latest.current.onSampleChange(json);
      })().catch(cause => {
        if (!signal.aborted) setResponse({ request, error: translateError(cause) });
      });
    }, 100);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [request, readRecord, readExamples]);

  const insert = (path: string, list?: string) => {
    const view = viewRef.current;
    if (!view || props.disabled || !outline || view.state.doc.toString() !== input.source) return;
    const { from, to } = view.state.selection.main;
    const { insert, cursor } = fieldInsertion(path, list);
    view.dispatch({
      changes: { from, to, insert }, selection: { anchor: from + cursor }, scrollIntoView: true,
      annotations: isolateHistory.of("full"), userEvent: "input",
    });
    setPicker(false);
    view.focus();
  };

  const select = ({ from, to }: { from: number; to: number }, source = false) => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() !== input.source) return;
    setSetup(false);
    if (source) setVisual(false);
    requestAnimationFrame(() => {
      if (viewRef.current !== view || view.state.doc.toString() !== input.source) return;
      view.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from) });
      view.focus();
    });
  };

  const error = outline?.problem?.message || current?.error;
  const identity = record ? [`#${record.id} · ${record.table}`, preview?.label].filter(Boolean).join(" · ") : tr("text-workspace-sample");
  return (
    <div className="@container min-w-0">
      <div className="grid min-w-0 divide-y overflow-hidden rounded-md border @4xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @4xl:divide-x @4xl:divide-y-0">
        <section className="min-w-0">
          <div className="flex min-h-12 flex-wrap items-center gap-1 border-b p-2">
            <Button type="button" size="sm" variant={!setup && visual ? "secondary" : "ghost"} aria-pressed={!setup && visual}
              onClick={() => { setSetup(false); setVisual(true); }}>{tr("text-workspace-visual")}</Button>
            <Button type="button" size="sm" variant={!setup && !visual ? "secondary" : "ghost"} aria-pressed={!setup && !visual}
              onClick={() => { setSetup(false); setVisual(false); }}>{tr("text-workspace-source")}</Button>
            <Button type="button" size="sm" variant={setup ? "secondary" : "ghost"} aria-pressed={setup}
              onClick={() => setSetup(!setup)}>{tr("text-workspace-setup")}</Button>
            {!setup && <>
              <Button type="button" size="sm" variant="outline" aria-expanded={picker} className="@6xl:hidden" disabled={props.disabled}
                onClick={() => setPicker(!picker)}>{tr("text-workspace-insert")}</Button>
              <Button type="button" size="icon-sm" variant="ghost" className="ml-auto" aria-label={tr("text-workspace-undo")} title={tr("text-workspace-undo")}
                disabled={props.disabled} onClick={() => { if (viewRef.current) { undo(viewRef.current); viewRef.current.focus(); } }}><Undo2 /></Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={tr("text-workspace-redo")} title={tr("text-workspace-redo")}
                disabled={props.disabled} onClick={() => { if (viewRef.current) { redo(viewRef.current); viewRef.current.focus(); } }}><Redo2 /></Button>
            </>}
          </div>
          <div className={setup ? "hidden" : "grid min-w-0 @6xl:grid-cols-[12rem_minmax(0,1fr)]"}>
            <div className={`${picker ? "block" : "hidden"} h-60 min-w-0 border-b @6xl:block @6xl:h-[clamp(24rem,58vh,48rem)] @6xl:border-r @6xl:border-b-0`}>
              <FieldPicker key={JSON.stringify([props.profile, rootName, scope])} profile={props.profile} rootTable={props.rootTable}
                tables={props.tables} tags={tags} scope={scope} attachment={props.attachment} disabled={props.disabled || !outline} onInsert={insert} />
            </div>
            <div ref={host} className="h-[clamp(24rem,58vh,48rem)] min-w-0 overflow-hidden max-sm:h-[45dvh]" />
          </div>
          {setup && <div className="h-[clamp(24rem,58vh,48rem)] overflow-auto p-3">
            <TextPdfSettings text={preview?.text ?? ""} layout={props.layout} onChange={props.onLayoutChange} disabled={props.disabled} />
          </div>}
          {!setup && <p className="border-t p-2 text-xs text-muted-foreground">{tr("text-workspace-spacing")}</p>}
          {fit && <div className="border-t p-2 text-sm">
            <p className="text-muted-foreground">{tr("text-workspace-width", { capacity: String(fit.capacity), widest: String(fit.widest) })}</p>
            {fit.lines.length > 0 && <div className="mt-1 max-h-40 space-y-2 overflow-auto text-warning-text">
              <p>{tr("text-workspace-wrap")}</p>
              {fit.lines.map(line => (
                <div key={line.number} className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1">
                    {tr("text-workspace-line", { line: String(line.number), length: String(line.length) })}
                    {line.fields[0] && <Button type="button" size="xs" variant="outline" onClick={() => select(line.fields[0], true)}>{tr("text-workspace-jump")}</Button>}
                  </div>
                  <pre className="overflow-auto text-xs">{line.text}</pre>
                </div>
              ))}
            </div>}
          </div>}
        </section>

        <section className="min-w-0" aria-label={tr("gui-preview")}>
          <div className="flex min-h-12 flex-wrap items-center gap-1 border-b p-2">
            <Button type="button" size="sm" variant={showText ? "ghost" : "secondary"} aria-pressed={!showText} onClick={() => setShowText(false)}>PDF</Button>
            <Button type="button" size="sm" variant={showText ? "secondary" : "ghost"} aria-pressed={showText} onClick={() => setShowText(true)}>{tr("text-workspace-text")}</Button>
            <span className="min-w-28 flex-1 break-words px-1 text-sm font-medium" title={identity}>{identity}</span>
            {root && root.issued !== "list" && <>
              <Button type="button" size="sm" variant="outline" disabled={props.disabled} onClick={() => setChoose(true)}>
                {tr("text-workspace-choose")}
              </Button>
              <RecordPickDialog key={JSON.stringify([props.profile, root.name])} open={choose && !props.disabled} onOpenChange={setChoose}
                profile={root.profileName ?? props.profile} targetTable={root.name} fieldName={root.name}
                onChoose={id => {
                  const normalized = normalizeRecordId(id);
                  if (normalized) setSelection({ profile: props.profile, table: root.name, owner: root.profileName, id: normalized });
                }} />
            </>}
            {record && <Button type="button" size="sm" variant="ghost" disabled={props.disabled} onClick={() => setSelection(undefined)}>{tr("text-workspace-sample")}</Button>}
          </div>
          {error ? <div className="space-y-2 p-2">
            <ErrorAlert>{error}</ErrorAlert>
            {!outline?.problem && <Button type="button" size="sm" variant="outline" onClick={() => setRevision(value => value + 1)}>{tr("common-retry")}</Button>}
          </div> : <>
            <div hidden={showText}>
              <TextPdfPreview profile={props.profile} text={preview?.text} record={record} layout={props.layout} allowOutput={false} onFallback={() => setShowText(true)} />
            </div>
            {showText && <pre className="h-[clamp(24rem,58vh,48rem)] min-w-0 overflow-auto p-3 font-mono text-sm">
              {!preview ? tr("common-loading") : preview.segments.map((segment, index) => {
                const field = segment.field;
                if (!field) return segment.text;
                const link = links.get(field.from);
                return <button key={index} type="button" className="cursor-pointer text-left hover:underline"
                  style={{ color: link ? "var(--syntax-string)" : "var(--syntax-function)" }}
                  title={link ? tr("text-template-from-link", link) : tr("text-template-field", { path: field.path })}
                  onClick={() => select(field)}>{segment.text}</button>;
              })}
            </pre>}
          </>}
          {preview?.placeholders && <FeedbackAlert tone="warning">{tr("text-workspace-placeholder")}</FeedbackAlert>}
          <div className="flex flex-wrap items-center gap-1 border-t p-2 text-xs text-muted-foreground">
            <span className="min-w-24 flex-1">{record ? tr("text-workspace-record-note") : tr("text-workspace-sample-note")}</span>
            <Button type="button" size="xs" variant="ghost" disabled={props.disabled || !preview} onClick={() => setRevision(value => value + 1)}>{tr("common-refresh")}</Button>
          </div>
        </section>
      </div>
    </div>
  );
}
