import { useEffect, useId, useRef, useState } from "react";
import { EditorState, Compartment, Transaction } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { StreamLanguage, bracketMatching, indentOnInput, syntaxHighlighting, HighlightStyle, syntaxTree } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { scheme } from "@codemirror/legacy-modes/mode/scheme";
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, acceptCompletion, startCompletion, type CompletionResult, type CompletionSource } from "@codemirror/autocomplete";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { lintGutter } from "@codemirror/lint";
import { serverCompletionSource } from "@codemirror/lsp-client";
import { Maximize2, Minimize2 } from "lucide-react";
import { scriptsApi } from "@/scripts/api";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { completeSteelReference } from "@/scripts/lib/steelReferences";
import { sharedSchemeLsp, type SchemeLspHandle, type SchemeLspStatus } from "@/scripts/lib/sharedSchemeLsp";
import type { SteelColumn, SteelEditorContext } from "@/scripts/lib/steelEditor";
import { uiText } from "@/shared/utils/uiText";

export type SteelEditorProps = {
  value: string;
  onChange: (value: string) => void;
  columns: SteelColumn[];
  currentTable?: string;
  targetColumn?: string;
  referenceTables?: SteelEditorContext["referenceTables"];
  relationships?: SteelEditorContext["relationships"];
  onReferenceTableRequested?: (table: string) => void;
  extraCompletions?: CompletionSource;
  compact?: boolean;
  label?: string | null;
  disabled?: boolean;
  id?: string;
};

const appHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--syntax-keyword, var(--primary))", fontWeight: "600" },
  { tag: [tags.string, tags.character], color: "var(--syntax-string, var(--foreground))" },
  { tag: tags.number, color: "var(--syntax-number, var(--primary))" },
  { tag: [tags.bool, tags.atom], color: "var(--syntax-constant, var(--primary))" },
  { tag: [tags.function(tags.variableName), tags.standard(tags.variableName)], color: "var(--syntax-function, var(--primary))" },
  { tag: tags.variableName, color: "var(--syntax-variable, var(--foreground))" },
  { tag: tags.typeName, color: "var(--syntax-type, var(--primary))" },
  { tag: tags.comment, color: "var(--syntax-comment, var(--muted-foreground))", fontStyle: "italic" },
  { tag: [tags.operator, tags.punctuation], color: "var(--syntax-operator, var(--foreground))" },
  { tag: tags.invalid, color: "var(--destructive-text)", textDecoration: "underline" },
]);

const theme = EditorView.theme({
  "&": { backgroundColor: "var(--background)", color: "var(--foreground)", fontSize: "1rem" },
  ".cm-content": { fontFamily: "var(--font-mono, monospace)", padding: "12px 0", caretColor: "var(--foreground)" },
  ".cm-scroller": { overflow: "auto" },
  ".cm-gutters": { backgroundColor: "var(--muted)", color: "var(--muted-foreground)", border: "none" },
  ".cm-activeLine": { backgroundColor: "var(--cursorline)" },
  "&.cm-focused": { outline: "none" },
  ".cm-panels": { backgroundColor: "var(--muted)", color: "var(--foreground)" },
  ".cm-searchMatch": { backgroundColor: "var(--selection)", color: "var(--selection-foreground)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--cursor)", color: "var(--cursor-foreground)", fontWeight: "700" },
  ".cm-searchMatch.cm-searchMatch-selected *": { color: "inherit !important" },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: "var(--accent)", color: "var(--accent-foreground)", outline: "1px solid var(--ring)" },
  "&.cm-focused .cm-nonmatchingBracket": { color: "var(--destructive-text)" },
  ".cm-content ::selection": { backgroundColor: "var(--selection)", color: "var(--selection-foreground)" },
  ".cm-cursor": { borderLeftColor: "var(--ring)" },
  ".cm-tooltip": { backgroundColor: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--accent)", color: "var(--accent-foreground)", fontWeight: "600" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "var(--selection)" },
});

function mergeCompletionResults(
  primary: CompletionResult | null | undefined,
  secondary: CompletionResult | null | undefined,
): CompletionResult | null {
  if (!primary) return secondary ?? null;
  if (!secondary) return primary;
  if (primary.from !== secondary.from) return primary;
  const seen = new Set(primary.options.map((option) => option.label));
  const merged = [...primary.options, ...secondary.options.filter((option) => !seen.has(option.label))];
  return { ...primary, options: merged };
}

export function SteelEditor(props: SteelEditorProps) {
  const generatedId = useId();
  const editorId = props.id ?? `steel-editor-${generatedId.replace(/:/g, "")}`;
  const collapsedHeight = props.compact ? "96px" : "288px";
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const lspHandleRef = useRef<SchemeLspHandle | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [expanded, setExpanded] = useState(false);
  const [lspStatus, setLspStatus] = useState<SchemeLspStatus>("steel-lsp-connecting");
  const [error, setError] = useState("");
  const [editable] = useState(() => new Compartment());
  const [size] = useState(() => new Compartment());

  useEffect(() => {
    if (!host.current) return;
    let disposed = false;
    let lspReady = false;
    const lsp = new Compartment();
    const completion: CompletionSource = async (context) => {
      const token = syntaxTree(context.state).resolveInner(context.pos, -1);
      if (/comment/i.test(token.name)) return null;
      const inString = /string/i.test(token.name);
      const current = latest.current;
      try {
        const extra = current.extraCompletions ? await current.extraCompletions(context) : null;
        if (context.aborted) return null;
        if (inString) return extra ?? null;

        const items = await completeSteelReference(context.state.doc.toString(), context.pos, current, scriptsApi.completeLogicReferences, (table) => { if (!context.aborted && !disposed) current.onReferenceTableRequested?.(table); });
        if (context.aborted) return null;
        if (items !== undefined) {
          if (!items.length) return extra ?? null;
          return {
            from: items[0].replacement.start,
            to: items[0].replacement.end,
            filter: false,
            options: items.map((item) => ({
              label: item.label,
              detail: item.detail,
              type: "variable",
              apply(view: EditorView, _completion: unknown, from: number, to: number) {
                view.dispatch({ changes: { from, to, insert: item.insertText }, selection: { anchor: from + item.insertText.length }, userEvent: "input.complete" });
                if (/[.(]$| via $/.test(item.insertText)) queueMicrotask(() => { if (!disposed) startCompletion(view); });
              },
            })),
          };
        }
        const server = lspReady ? await serverCompletionSource(context) : null;
        if (context.aborted) return null;
        return mergeCompletionResults(extra, server);
      } catch (cause) {
        if (!context.aborted && !disposed) setError(translateError(cause));
        return null;
      }
    };
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          lineNumbers(), history(), drawSelection(), highlightActiveLine(), highlightSelectionMatches(),
          StreamLanguage.define(scheme), syntaxHighlighting(appHighlightStyle),
          bracketMatching(), indentOnInput(), closeBrackets(), lintGutter(), theme,
          autocompletion({ override: [completion] }),
          keymap.of([{ key: "Tab", run: acceptCompletion }, ...completionKeymap, ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
          editable.of([EditorState.readOnly.of(Boolean(latest.current.disabled)), EditorView.editable.of(!latest.current.disabled)]),
          size.of(EditorView.theme({ ".cm-content": { minHeight: latest.current.compact ? "96px" : "288px" } })),
          lsp.of([]),
          EditorView.contentAttributes.of({ id: editorId, "aria-label": latest.current.label ?? tr("msg-steel-source"), spellcheck: "false" }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !update.transactions.every((transaction) => transaction.annotation(Transaction.userEvent) === "external")) {
              latest.current.onChange(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    const handle = sharedSchemeLsp.acquire((next) => {
      if (disposed) return;
      setLspStatus(next.status);
      setError(next.error);
      if (next.status === "steel-lsp-connected" && next.client) {
        lspReady = true;
        view.dispatch({ effects: lsp.reconfigure(next.client.plugin(`file:///kompress/${encodeURIComponent(editorId)}.scm`, "scheme")) });
      } else {
        lspReady = false;
        view.dispatch({ effects: lsp.reconfigure([]) });
      }
    });
    lspHandleRef.current = handle;
    return () => {
      disposed = true;
      lspReady = false;
      lspHandleRef.current = null;
      view.destroy();
      viewRef.current = null;
      handle.release();
    };
  }, [editorId, editable, size]);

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
    viewRef.current?.dispatch({ effects: size.reconfigure(EditorView.theme({ ".cm-content": { minHeight: expanded ? "70vh" : collapsedHeight } })) });
  }, [expanded, collapsedHeight, size]);
  useEffect(() => {
    const view = viewRef.current;
    if (view?.hasFocus) startCompletion(view);
  }, [props.referenceTables, props.columns]);

  const resolvedLabel = props.label === undefined ? tr("msg-steel-source") : props.label;

  return (
    <div className="min-w-0 max-w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {resolvedLabel !== null ? (
          <label className="text-sm font-medium" htmlFor={editorId}>{resolvedLabel}</label>
        ) : <span />}
        <div className="flex items-center gap-3 max-sm:flex-wrap">
          <span className={`${uiText.hint} max-sm:hidden`}>{tr("msg-complete-with")} <kbd className="rounded border bg-muted px-1 font-mono">{tr("msg-ctrl-space")}</kbd></span>
          <Button type="button" variant="ghost" size="sm" aria-pressed={expanded} aria-controls={editorId} onClick={() => setExpanded((current) => !current)}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
            {tr(expanded ? "steel-editor-collapse" : "steel-editor-expand")}
          </Button>
        </div>
      </div>
      <div ref={host} className="min-w-0 overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring" />
      <div className="flex items-center gap-2 text-xs text-muted-foreground max-sm:flex-wrap" role="status">
        {tr(lspStatus)}
        {lspStatus === "steel-lsp-unavailable" && <Button type="button" variant="ghost" size="sm" onClick={() => lspHandleRef.current?.retry()}>{tr("steel-lsp-retry")}</Button>}
      </div>
      {error && <p className="text-xs text-destructive-text" role="alert">{error}</p>}
    </div>
  );
}
