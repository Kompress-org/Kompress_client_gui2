import { api } from "@/api/tauri";
import { completeSteelReference } from "@/lib/forms/steelReferences";
import { translate as tr } from "@/i18n";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CompositionEvent,
  type KeyboardEvent,
  type UIEvent,
} from "react";

import {
  type SteelEditorContext,
  type SteelCompletionItem,
  type SteelDiagnostic,
  type SteelColumn,
  type SteelDocumentAnalysis,
  type SteelToken,
} from "@/lib/forms/steelEditor";
import { SteelLanguageServer } from "@/lib/forms/steelLanguageServer";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Maximize2, Minimize2 } from "lucide-react";

/** Props for the dependency-free Steel source editor. */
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

function columnKey(column: SteelColumn | string): string {
  return typeof column === "string" ? `${column}\u0000` : `${column.name}\u0000${column.type ?? ""}`;
}

function sameContext(
  previous: SteelEditorContext,
  next: SteelEditorContext,
): boolean {
  const previousColumns = previous.columns ?? [];
  return previous.referenceTables === next.referenceTables
    && previous.relationships === next.relationships
    && previous.currentTable === next.currentTable
    && previous.targetColumn === next.targetColumn
    && previousColumns.length === (next.columns ?? []).length
    && previousColumns.every((column, index) => columnKey(column) === columnKey(next.columns![index]));
}

const severityPresentation = {
  error: {
    icon: "×",
    labelKey: "msg-error",
    text: "text-destructive",
    border: "border-destructive/35 bg-destructive/5",
    dot: "bg-destructive",
  },
  warning: {
    icon: "!",
    labelKey: "msg-warning",
    text: "text-amber-700 dark:text-amber-400",
    border: "border-amber-500/35 bg-amber-500/5",
    dot: "bg-amber-500",
  },
  info: {
    icon: "i",
    labelKey: "msg-info",
    text: "text-sky-700 dark:text-sky-400",
    border: "border-sky-500/35 bg-sky-500/5",
    dot: "bg-sky-500",
  },
} as const;

function tokenClass(type: string) {
  const normalized = type.toLowerCase();

  if (normalized.includes("comment")) return tr("ui-text-muted-foreground-italic");
  if (normalized.includes("string")) return tr("ui-text-emerald-700-dark-text-emerald-400");
  if (normalized.includes("number")) return tr("ui-text-amber-700-dark-text-amber-400");
  if (normalized.includes("keyword") || normalized.includes("special")) {
    return tr("ui-text-fuchsia-700-dark-text-fuchsia-400-font-semibold");
  }
  if (normalized.includes("function") || normalized.includes("builtin")) {
    return tr("ui-text-blue-700-dark-text-blue-400");
  }
  if (normalized.includes("column") || normalized.includes("field")) {
    return tr("ui-text-cyan-700-dark-text-cyan-400");
  }
  if (normalized.includes("boolean") || normalized.includes("constant")) {
    return tr("ui-text-violet-700-dark-text-violet-400");
  }
  if (normalized.includes("paren") || normalized.includes("punctuation")) {
    return "text-foreground/70";
  }

  return "text-foreground";
}

function highlightedSource(
  source: string,
  tokens: SteelToken[],
) {
  const ordered = [...tokens]
    .map((token) => ({
      ...token,
      start: Math.max(0, Math.min(source.length, token.start)),
      end: Math.max(0, Math.min(source.length, token.end)),
    }))
    .filter((token) => token.end > token.start)
    .sort((left, right) => left.start - right.start || left.end - right.end);
  const content = [];
  let offset = 0;

  for (const token of ordered) {
    if (token.start < offset) continue;
    if (token.start > offset) content.push(source.slice(offset, token.start));
    content.push(
      <span className={tokenClass(token.kind)} key={`${token.start}:${token.end}:${token.kind}`}>
        {source.slice(token.start, token.end) || token.text}
      </span>,
    );
    offset = token.end;
  }

  if (offset < source.length) content.push(source.slice(offset));
  // A trailing sentinel keeps the final empty line at the same height as the textarea.
  content.push(<span key="editor-sentinel">{"\u200b"}</span>);
  return content;
}

/**
 * A controlled Steel editor with highlighting, diagnostics, and contextual
 * completion. The underlying textarea remains the only editable element.
 */
export function SteelEditor({
  value,
  onChange,
  columns,
  currentTable,
  targetColumn,
  referenceTables,
  relationships,
  onReferenceTableRequested,
  disabled = false,
  id,
}: SteelEditorProps) {
  const generatedId = useId();
  const editorId = id ?? `steel-editor-${generatedId.replace(/:/g, "")}`;
  const descriptionId = `${editorId}-description`;
  const diagnosticsId = `${editorId}-diagnostics`;
  const completionId = `${editorId}-completions`;
  const documentUri = `steel://embedded-editor/${editorId}`;
  const [languageServer] = useState(() => {
    const server = new SteelLanguageServer();
    server.initialize();
    return server;
  });
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const [cursorOffset, setCursorOffset] = useState(0);
  const [completionOpen, setCompletionOpen] = useState(false);
  const [activeCompletion, setActiveCompletion] = useState(0);
  const [hasFocus, setHasFocus] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const localAnalysis = useMemo(
    (): SteelDocumentAnalysis => {
      const context = { columns, currentTable, targetColumn, referenceTables, relationships };
      const previous = languageServer.getDocument(documentUri);
      if (!previous) {
        languageServer.didOpen({
          textDocument: { uri: documentUri, version: 1, text: value, languageId: "steel" },
          context,
        });
      } else if (previous.text !== value || !sameContext(previous.context, context)) {
        languageServer.didChange({
          textDocument: { uri: documentUri, version: previous.version + 1 },
          contentChanges: [{ text: value }],
          context,
        });
      }
      const result = languageServer.analyzeDocument(documentUri, cursorOffset);
      if ("code" in result && "message" in result) {
        return { tokens: [], diagnostics: [], completions: [], validationAuthority: "server" };
      }
      return result;
    },
    [columns, referenceTables, relationships, currentTable, cursorOffset, documentUri, languageServer, targetColumn, value],
  );
  const completionContext = useMemo(() => ({ columns, currentTable, targetColumn, referenceTables, relationships }), [columns, currentTable, targetColumn, referenceTables, relationships]);
  const [referenceResult, setReferenceResult] = useState<{
    value: string; cursor: number; context: SteelEditorContext; items: SteelCompletionItem[] | undefined;
  }>();
  const [referenceError, setReferenceError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setReferenceError("");
    if (!hasFocus || !completionOpen || disabled) return;
    const token = localAnalysis.tokens.find((item) => item.start <= cursorOffset && cursorOffset <= item.end);
    if (token?.kind === "comment" || token?.kind === "string" || token?.kind === "invalid") return;
    void completeSteelReference(value, cursorOffset, completionContext, api.completeLogicReferences, (table) => { if (!cancelled) onReferenceTableRequested?.(table); }).then((items) => {
      if (!cancelled) setReferenceResult({ value, cursor: cursorOffset, context: completionContext, items });
    }).catch((cause) => {
      if (!cancelled) setReferenceError(String(cause));
    });
    return () => { cancelled = true; };
  }, [value, cursorOffset, completionContext, hasFocus, completionOpen, disabled, localAnalysis.tokens, onReferenceTableRequested]);
  const referenceItems = referenceResult?.value === value && referenceResult.cursor === cursorOffset && referenceResult.context === completionContext
    ? referenceResult.items : undefined;
  const analysis = { ...localAnalysis, completions: referenceItems ?? localAnalysis.completions.filter((item) => !item.label.startsWith("@")) };
  const lineCount = Math.max(1, value.split("\n").length);
  const diagnosticLines = useMemo(() => {
    const byLine = new Map<number, SteelDiagnostic["severity"]>();
    const rank = { error: 3, warning: 2, info: 1 } as const;
    for (const diagnostic of analysis.diagnostics) {
      const line = diagnostic.startPosition.line;
      const current = byLine.get(line);
      if (!current || rank[diagnostic.severity] > rank[current]) {
        byLine.set(line, diagnostic.severity);
      }
    }
    return byLine;
  }, [analysis.diagnostics]);
  const completionVisible =
    hasFocus && completionOpen && !disabled && analysis.completions.length > 0;
  const boundedCompletion = Math.min(
    activeCompletion,
    Math.max(0, analysis.completions.length - 1),
  );

  useEffect(() => {
    if (activeCompletion >= analysis.completions.length) setActiveCompletion(0);
  }, [activeCompletion, analysis.completions.length]);

  useEffect(() => () => {
    languageServer.didClose({ textDocument: { uri: documentUri } });
  }, [documentUri, languageServer]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Let the page own vertical scrolling. A fixed-height, overflow-auto editor
    // creates a second vertical scrollbar beside the page scrollbar.
    textarea.style.height = "auto";
    textarea.style.height = `${Math.max(expanded ? window.innerHeight * 0.7 : 288, textarea.scrollHeight)}px`;
  }, [value, expanded]);

  function syncScroll(event: UIEvent<HTMLTextAreaElement>) {
    const { scrollLeft, scrollTop } = event.currentTarget;
    if (highlightRef.current) {
      highlightRef.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    }
    if (gutterRef.current) {
      gutterRef.current.style.transform = `translateY(${-scrollTop}px)`;
    }
  }

  function updateCursor(textarea: HTMLTextAreaElement, offerCompletions = false) {
    setCursorOffset(textarea.selectionStart ?? 0);
    if (offerCompletions && !composingRef.current) {
      setActiveCompletion(0);
      setCompletionOpen(true);
    }
  }

  function chooseCompletion(index: number) {
    const completion = analysis.completions[index];
    if (!completion) return;

    const start = Math.max(0, Math.min(value.length, completion.replacement.start));
    const end = Math.max(start, Math.min(value.length, completion.replacement.end));
    const nextValue = `${value.slice(0, start)}${completion.insertText}${value.slice(end)}`;
    const nextCursor = start + completion.insertText.length;
    onChange(nextValue);
    setCursorOffset(nextCursor);
    setCompletionOpen(/[.(]$| via $/.test(completion.insertText));
    setActiveCompletion(0);

    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
      setCursorOffset(nextCursor);
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || composingRef.current) return;

    if ((event.ctrlKey || event.metaKey) && event.code === "Space") {
      event.preventDefault();
      setActiveCompletion(0);
      setCompletionOpen(true);
      return;
    }

    if (!completionVisible) {
      if (event.key === "Escape") setCompletionOpen(false);
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setActiveCompletion((current) =>
        (current + direction + analysis.completions.length) % analysis.completions.length,
      );
      return;
    }

    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      chooseCompletion(boundedCompletion);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setCompletionOpen(false);
    }
  }

  function handleCompositionStart() {
    composingRef.current = true;
    setCompletionOpen(false);
  }

  function handleCompositionEnd(event: CompositionEvent<HTMLTextAreaElement>) {
    composingRef.current = false;
    updateCursor(event.currentTarget, true);
  }

  const errorCount = analysis.diagnostics.filter((item) => item.severity === "error").length;
  const warningCount = analysis.diagnostics.filter((item) => item.severity === "warning").length;
  const status = analysis.diagnostics.length
    ? tr("steel-diagnostic-summary", { errors: errorCount, warnings: warningCount })
    : tr("msg-no-editor-diagnostics");

  return (
    <div className="min-w-0 max-w-full space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label className="text-sm font-medium" htmlFor={editorId}>{tr("msg-steel-source")}</label>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            {tr("msg-complete-with")}
            <kbd className="rounded border bg-muted px-1 font-mono">{tr("msg-ctrl-space")}</kbd>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={expanded}
            aria-controls={editorId}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            {tr(expanded ? "steel-editor-collapse" : "steel-editor-expand")}
          </Button>
        </div>
      </div>
      <p className="sr-only" id={descriptionId}>
        {tr("msg-steel-code-editor-suggestions-may-appear-while-typing-u")}
      </p>

      <div
        className={cn(
          "relative isolate max-w-full rounded-md border bg-background shadow-xs",
          "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
          disabled && "opacity-60"
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-11 overflow-hidden rounded-l-md border-r bg-muted/45"
        >
          <div className="py-3 font-mono text-xs leading-5 text-muted-foreground" ref={gutterRef}>
            {Array.from({ length: lineCount }, (_, index) => {
              const line = index + 1;
              const severity = diagnosticLines.get(line);
              return (
                <div className="relative h-5 pr-2 text-right" key={line}>
                  {severity ? (
                    <span
                      className={cn(
                        "absolute left-1.5 top-[0.45rem] size-1.5 rounded-full",
                        severityPresentation[severity].dot
                      )}
                    />
                  ) : null}
                  {line}
                </div>
              );
            })}
          </div>
        </div>

        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden pl-11">
          <div
            className="min-h-full min-w-full whitespace-pre p-3 font-mono text-sm leading-5"
            ref={highlightRef}
          >
            {highlightedSource(value, analysis.tokens)}
          </div>
        </div>

        <textarea
          aria-autocomplete="list"
          aria-activedescendant={completionVisible ? `${completionId}-${boundedCompletion}` : undefined}
          aria-controls={completionVisible ? completionId : undefined}
          aria-describedby={`${descriptionId} ${diagnosticsId}`}
          aria-expanded={completionVisible}
          aria-haspopup="listbox"
          aria-invalid={errorCount > 0}
          className={cn(
            "relative z-20 block min-h-72 w-full max-w-full resize-none overflow-x-auto overflow-y-hidden bg-transparent py-3 pl-[3.5rem] pr-3",
            "whitespace-pre font-mono text-sm leading-5 text-transparent caret-foreground outline-none placeholder:text-muted-foreground/60",
            "selection:bg-primary/25 disabled:cursor-not-allowed"
          )}
          disabled={disabled}
          id={editorId}
          onBlur={() => {
            setHasFocus(false);
            setCompletionOpen(false);
          }}
          onChange={(event) => {
            onChange(event.currentTarget.value);
            updateCursor(event.currentTarget, true);
          }}
          onClick={(event) => updateCursor(event.currentTarget)}
          onCompositionEnd={handleCompositionEnd}
          onCompositionStart={handleCompositionStart}
          onFocus={() => setHasFocus(true)}
          onKeyDown={handleKeyDown}
          onKeyUp={(event) => updateCursor(event.currentTarget)}
          onScroll={syncScroll}
          onSelect={(event) => updateCursor(event.currentTarget)}
          ref={textareaRef}
          spellCheck={false}
          placeholder={tr("msg-steel-get-column-orders-amount-1")}
          value={value}
        />

        {completionVisible ? (
          <div
            aria-label={tr("msg-steel-completions")}
            className="absolute left-12 right-2 top-[calc(100%-12rem)] z-30 max-h-48 overflow-auto overscroll-contain rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
            id={completionId}
            role="listbox"
          >
            {analysis.completions.map((completion, index) => (
              <button
                aria-selected={index === boundedCompletion}
                className={cn(
                  "flex w-full items-start justify-between gap-3 rounded-sm px-2 py-1.5 text-left text-sm",
                  "hover:bg-accent hover:text-accent-foreground",
                  index === boundedCompletion && "bg-accent text-accent-foreground"
                )}
                id={`${completionId}-${index}`}
                key={`${completion.label}:${completion.replacement.start}:${index}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseCompletion(index)}
                role="option"
                tabIndex={-1}
                type="button"
              >
                <code className="min-w-0 overflow-hidden text-ellipsis font-mono font-medium">
                  {completion.label}
                </code>
                <span className="truncate text-xs text-muted-foreground">{completion.detail}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {referenceError && <p className="text-xs text-destructive" role="status">{referenceError}</p>}
      <div className="sr-only" id={diagnosticsId} role="status" aria-live="polite">{status}</div>

      <div className="space-y-1" aria-label={tr("msg-steel-diagnostics")}>
        {analysis.diagnostics.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tr("msg-no-editor-diagnostics")}</p>
        ) : (
          analysis.diagnostics.map((diagnostic, index) => {
            const presentation = severityPresentation[diagnostic.severity];
            return (
              <div
                className={cn("flex gap-2 rounded border px-2.5 py-2 text-xs", presentation.border)}
                key={`${diagnostic.start}:${diagnostic.end}:${diagnostic.message}:${index}`}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-px flex size-4 shrink-0 items-center justify-center rounded-full border font-bold leading-none",
                    presentation.text
                  )}
                >
                  {presentation.icon}
                </span>
                <p className="min-w-0 break-words">
                  <span className={cn("font-medium", presentation.text)}>
                    {tr(presentation.labelKey)}
                    {" "}
                    {tr("msg-line")}
                    {diagnostic.startPosition.line}
                    {tr("msg-column")}
                    {diagnostic.startPosition.column}
                  </span>
                  {" "}
                  <span className="text-foreground/85">{diagnostic.message}</span>
                </p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
