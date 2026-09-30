import { useEffect, useId, useRef, useState } from "react";
import { EditorState, Compartment, Transaction } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { StreamLanguage, bracketMatching, indentOnInput, syntaxHighlighting, HighlightStyle, syntaxTree } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { scheme } from "@codemirror/legacy-modes/mode/scheme";
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, acceptCompletion, startCompletion, type CompletionSource } from "@codemirror/autocomplete";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { lintGutter } from "@codemirror/lint";
import { LSPClient, serverCompletionSource, hoverTooltips, signatureHelp, serverDiagnostics } from "@codemirror/lsp-client";
import { Maximize2, Minimize2 } from "lucide-react";
import { api } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { Button } from "@/components/ui/button";
import { completeSteelReference } from "@/lib/forms/steelReferences";
import { connectSchemeLsp } from "@/lib/forms/schemeLspTransport";
import type { SteelColumn, SteelEditorContext } from "@/lib/forms/steelEditor";
import { uiText } from "@/lib/uiText";

export type SteelEditorProps = {
  value: string;
  onChange: (value: string) => void;
  columns: SteelColumn[];
  currentTable?: string;
  targetColumn?: string;
  referenceTables?: SteelEditorContext["referenceTables"];
  relationships?: SteelEditorContext["relationships"];
  onReferenceTableRequested?: (table: string) => void;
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
  { tag: tags.invalid, color: "var(--destructive-surface-foreground)", textDecoration: "underline" },
]);

const theme = EditorView.theme({
  "&": { backgroundColor: "var(--background)", color: "var(--foreground)", fontSize: "1rem" },
  ".cm-content": { fontFamily: "var(--font-mono, monospace)", padding: "12px 0", caretColor: "var(--foreground)" },
  ".cm-scroller": { overflow: "auto" },
  ".cm-gutters": { backgroundColor: "var(--muted)", color: "var(--muted-foreground)", border: "none" },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--muted) 40%, transparent)" },
  "&.cm-focused": { outline: "none" },
  ".cm-panels": { backgroundColor: "var(--muted)", color: "var(--foreground)" },
  ".cm-searchMatch": { backgroundColor: "var(--accent)", outline: "1px solid var(--primary)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--primary)", color: "var(--primary-foreground)", outline: "2px solid var(--primary)", fontWeight: "700" },
  ".cm-searchMatch.cm-searchMatch-selected *": { color: "inherit !important" },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: "var(--accent)", color: "var(--accent-foreground)", outline: "1px solid var(--ring)" },
  "&.cm-focused .cm-nonmatchingBracket": { color: "var(--destructive-surface-foreground)" },
  ".cm-content ::selection": { backgroundColor: "var(--primary)", color: "var(--primary-foreground)" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
  ".cm-tooltip": { backgroundColor: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--primary-surface)", color: "var(--foreground)", boxShadow: "inset 3px 0 0 var(--primary)", fontWeight: "600" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "var(--accent)", outline: "1px solid var(--primary)" },
});

export function SteelEditor(props: SteelEditorProps) {
  const generatedId = useId();
  const editorId = props.id ?? `steel-editor-${generatedId.replace(/:/g, "")}`;
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [expanded, setExpanded] = useState(false);
  const [lspStatus, setLspStatus] = useState("steel-lsp-connecting");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [editable] = useState(() => new Compartment());
  const [size] = useState(() => new Compartment());

  useEffect(() => {
    if (!host.current) return;
    let disposed = false;
    let transport: Awaited<ReturnType<typeof connectSchemeLsp>> | undefined;
    let client: LSPClient | undefined;
    let lspReady = false;
    let failed = false;
    const lsp = new Compartment();
    const fail = (message: string) => {
      if (disposed) return;
      lspReady = false;
      failed = true;
      viewRef.current?.dispatch({ effects: lsp.reconfigure([]) });
      client?.disconnect();
      transport?.close();
      setLspStatus("steel-lsp-unavailable");
      setError(message);
    };
    const completion: CompletionSource = async (context) => {
      const token = syntaxTree(context.state).resolveInner(context.pos, -1);
      if (/comment|string/i.test(token.name)) return null;
      const current = latest.current;
      try {
        const items = await completeSteelReference(context.state.doc.toString(), context.pos, current, api.completeLogicReferences, (table) => { if (!context.aborted && !disposed) current.onReferenceTableRequested?.(table); });
        if (context.aborted) return null;
        if (items !== undefined) {
          if (!items.length) return null;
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
        return lspReady ? await serverCompletionSource(context) : null;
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
          size.of(EditorView.theme({ ".cm-content": { minHeight: "288px" } })),
          lsp.of([]),
          EditorView.contentAttributes.of({ id: editorId, "aria-label": tr("msg-steel-source"), spellcheck: "false" }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !update.transactions.every((transaction) => transaction.annotation(Transaction.userEvent) === "external")) {
              latest.current.onChange(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    setError("");
    setLspStatus("steel-lsp-connecting");
    void connectSchemeLsp(fail).then(async (connection) => {
      if (disposed || failed) { connection.close(); return; }
      transport = connection;
      client = new LSPClient({
        timeout: 10000,
        // Keep server documentation as plain text instead of inserting arbitrary HTML.
        sanitizeHTML: (html) => {
          const template = document.createElement("template");
          template.innerHTML = html;
          const text = document.createElement("span");
          text.textContent = template.content.textContent ?? "";
          return text.innerHTML;
        },
        extensions: [hoverTooltips(), signatureHelp(), serverDiagnostics()],
      });
      client.connect(connection);
      await client.initializing;
      if (disposed || failed) return;
      view.dispatch({ effects: lsp.reconfigure(client.plugin(`file:///komp-ac/${encodeURIComponent(editorId)}.scm`, "scheme")) });
      lspReady = true;
      setLspStatus("steel-lsp-connected");
    }).catch((cause) => {
      fail(String(cause));
      transport?.close();
    });
    return () => {
      disposed = true;
      lspReady = false;
      view.destroy();
      viewRef.current = null;
      client?.disconnect();
      transport?.close();
    };
  }, [editorId, retry, editable, size]);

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
    viewRef.current?.dispatch({ effects: size.reconfigure(EditorView.theme({ ".cm-content": { minHeight: expanded ? "70vh" : "288px" } })) });
  }, [expanded, size, retry]);
  useEffect(() => {
    const view = viewRef.current;
    if (view?.hasFocus) startCompletion(view);
  }, [props.referenceTables, props.columns]);

  return (
    <div className="min-w-0 max-w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-medium" htmlFor={editorId}>{tr("msg-steel-source")}</label>
        <div className="flex items-center gap-3">
          <span className={uiText.hint}>{tr("msg-complete-with")} <kbd className="rounded border bg-muted px-1 font-mono">{tr("msg-ctrl-space")}</kbd></span>
          <Button type="button" variant="ghost" size="sm" aria-pressed={expanded} aria-controls={editorId} onClick={() => setExpanded((current) => !current)}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
            {tr(expanded ? "steel-editor-collapse" : "steel-editor-expand")}
          </Button>
        </div>
      </div>
      <div ref={host} className="min-w-0 overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring/50" />
      <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
        {tr(lspStatus)}
        {lspStatus === "steel-lsp-unavailable" && <Button type="button" variant="ghost" size="sm" onClick={() => setRetry((current) => current + 1)}>{tr("steel-lsp-retry")}</Button>}
      </div>
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}
