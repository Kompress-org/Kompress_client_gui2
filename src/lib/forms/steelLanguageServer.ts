import {
  analyzeSteelDocument,
  type SteelCompletionItem,
  type SteelDiagnostic,
  type SteelDocumentAnalysis,
  type SteelEditorContext,
  type SteelSpan,
  type SteelToken,
  type SteelTokenKind,
} from "./steelEditor.ts";
import { translate as tr } from "@/i18n";

export type LspPosition = { line: number; character: number };
export type LspRange = { start: LspPosition; end: LspPosition };

export type SteelTextDocument = {
  uri: string;
  version: number;
  text: string;
  context: SteelEditorContext;
};

export type InitializeParams = { processId?: number | null; rootUri?: string | null };
export type InitializeResult = {
  capabilities: {
    textDocumentSync: { openClose: true; change: 1 };
    completionProvider: { resolveProvider: false; triggerCharacters: string[] };
    semanticTokensProvider: {
      legend: { tokenTypes: readonly string[]; tokenModifiers: readonly string[] };
      full: true;
    };
    diagnosticProvider: {
      identifier: "steel-editor";
      interFileDependencies: false;
      workspaceDiagnostics: false;
    };
  };
  serverInfo: { name: "embedded-steel-language-server"; version: "1" };
};

export type DidOpenTextDocumentParams = {
  textDocument: { uri: string; version: number; text: string; languageId?: string };
  context?: SteelEditorContext;
};

export type DidChangeTextDocumentParams = {
  textDocument: { uri: string; version: number };
  contentChanges: readonly { text: string }[];
  context?: SteelEditorContext;
};
export type DidCloseTextDocumentParams = { textDocument: { uri: string } };

export type CompletionParams = { textDocument: { uri: string }; position: LspPosition };
export type SemanticTokensParams = { textDocument: { uri: string } };
export type DocumentDiagnosticParams = { textDocument: { uri: string } };

export type LspCompletionItem = {
  label: string;
  kind: number;
  detail: string;
  insertText: string;
  textEdit: { range: LspRange; newText: string };
};

export type LspCompletionList = { isIncomplete: false; items: LspCompletionItem[] };
export type LspSemanticTokens = { data: number[] };
export type LspDiagnostic = {
  range: LspRange;
  severity: 1 | 2;
  code: SteelDiagnostic["code"];
  source: "steel-editor";
  message: string;
  data: { advisory: true; validationAuthority: "server" };
};
export type LspDocumentDiagnosticReport = {
  kind: "full";
  items: LspDiagnostic[];
};

export const STEEL_SEMANTIC_TOKEN_TYPES = [
  "string",
  "number",
  "boolean",
  "comment",
  "function",
  "variable",
  "operator",
  "decorator",
] as const;

export const LSP_ERROR_CODES = {
  methodNotFound: -32601,
  invalidParams: -32602,
  serverNotInitialized: -32002,
} as const;

export type LanguageServerError = {
  code: (typeof LSP_ERROR_CODES)[keyof typeof LSP_ERROR_CODES];
  message: string;
};

export type SteelLanguageServerRequest = {
  id: number | string;
  method: string;
  params?: unknown;
};

export type SteelLanguageServerResult =
  | InitializeResult
  | LspCompletionList
  | LspSemanticTokens
  | LspDocumentDiagnosticReport
  | null;

export type SteelLanguageServerResponse =
  | { id: number | string; result: SteelLanguageServerResult }
  | { id: number | string; error: LanguageServerError };

export type SteelLanguageServerNotification = { method: string; params?: unknown };
export type NotificationResult = { handled: boolean; error?: LanguageServerError };

function finiteInteger(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function documentLineStarts(source: string): number[] {
  const starts = [0];
  for (let offset = 0; offset < source.length; offset += 1) {
    if (source[offset] === "\n") starts.push(offset + 1);
  }
  return starts;
}

function lineContentEnd(source: string, starts: readonly number[], line: number): number {
  const nextStart = starts[line + 1];
  if (nextStart === undefined) return source.length;
  let end = nextStart - 1;
  if (end > starts[line] && source[end - 1] === "\r") end -= 1;
  return end;
}

/** Convert a zero-based LSP UTF-16 position to a clamped JavaScript string offset. */
export function lspPositionToOffset(source: string, position: LspPosition): number {
  const starts = documentLineStarts(source);
  const line = Math.min(finiteInteger(position.line), starts.length - 1);
  const character = finiteInteger(position.character);
  return Math.min(starts[line] + character, lineContentEnd(source, starts, line));
}

/** Convert a JavaScript string offset to a zero-based LSP UTF-16 position. */
export function offsetToLspPosition(source: string, suppliedOffset: number): LspPosition {
  const offset = Math.min(finiteInteger(suppliedOffset), source.length);
  const starts = documentLineStarts(source);
  let low = 0;
  let high = starts.length;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (starts[middle] <= offset) low = middle;
    else high = middle;
  }
  return { line: low, character: offset - starts[low] };
}

export function steelSpanToLspRange(source: string, span: Pick<SteelSpan, "start" | "end">): LspRange {
  return {
    start: offsetToLspPosition(source, span.start),
    end: offsetToLspPosition(source, span.end),
  };
}

const TOKEN_TYPE_BY_KIND: Readonly<Record<SteelTokenKind, number>> = {
  string: 0,
  number: 1,
  boolean: 2,
  comment: 3,
  builtin: 4,
  identifier: 5,
  punctuation: 6,
  invalid: 7,
};

type AbsoluteSemanticToken = { line: number; character: number; length: number; tokenType: number };

function splitSemanticToken(source: string, token: SteelToken): AbsoluteSemanticToken[] {
  const output: AbsoluteSemanticToken[] = [];
  let offset = token.start;
  while (offset < token.end) {
    const position = offsetToLspPosition(source, offset);
    const newline = source.indexOf("\n", offset);
    let end = newline === -1 || newline >= token.end ? token.end : newline;
    if (end > offset && source[end - 1] === "\r") end -= 1;
    if (end > offset) {
      output.push({
        line: position.line,
        character: position.character,
        length: end - offset,
        tokenType: TOKEN_TYPE_BY_KIND[token.kind],
      });
    }
    if (newline === -1 || newline >= token.end) break;
    offset = newline + 1;
  }
  return output;
}

export function encodeSteelSemanticTokens(source: string, tokens: readonly SteelToken[]): number[] {
  const absolute = tokens.flatMap((token) => splitSemanticToken(source, token));
  const data: number[] = [];
  let previousLine = 0;
  let previousCharacter = 0;
  for (const token of absolute) {
    const deltaLine = token.line - previousLine;
    const deltaCharacter = deltaLine === 0 ? token.character - previousCharacter : token.character;
    data.push(deltaLine, deltaCharacter, token.length, token.tokenType, 0);
    previousLine = token.line;
    previousCharacter = token.character;
  }
  return data;
}

const COMPLETION_KIND = { form: 14, function: 3, column: 5, constant: 21 } as const;

export function steelCompletionToLsp(source: string, item: SteelCompletionItem): LspCompletionItem {
  return {
    label: item.label,
    kind: COMPLETION_KIND[item.kind],
    detail: item.detail,
    insertText: item.insertText,
    textEdit: { range: steelSpanToLspRange(source, item.replacement), newText: item.insertText },
  };
}

export function steelDiagnosticToLsp(source: string, item: SteelDiagnostic): LspDiagnostic {
  return {
    range: steelSpanToLspRange(source, item),
    severity: item.severity === "error" ? 1 : 2,
    code: item.code,
    source: "steel-editor",
    message: item.message,
    data: { advisory: true, validationAuthority: "server" },
  };
}

function error(code: LanguageServerError["code"], message: string): LanguageServerError {
  return { code, message };
}

export class SteelLanguageServer {
  private readonly documents = new Map<string, SteelTextDocument>();
  private initialized = false;
  private shuttingDown = false;
  private exited = false;

  initialize(_params: InitializeParams = {}): InitializeResult {
    this.initialized = true;
    return {
      capabilities: {
        textDocumentSync: { openClose: true, change: 1 },
        completionProvider: { resolveProvider: false, triggerCharacters: ["(", "@", ".", " ", '"'] },
        semanticTokensProvider: {
          legend: { tokenTypes: STEEL_SEMANTIC_TOKEN_TYPES, tokenModifiers: [] },
          full: true,
        },
        diagnosticProvider: {
          identifier: "steel-editor",
          interFileDependencies: false,
          workspaceDiagnostics: false,
        },
      },
      serverInfo: { name: "embedded-steel-language-server", version: "1" },
    };
  }

  didOpen(params: DidOpenTextDocumentParams): void {
    this.documents.set(params.textDocument.uri, {
      uri: params.textDocument.uri,
      version: params.textDocument.version,
      text: params.textDocument.text,
      context: params.context ?? {},
    });
  }

  didChange(params: DidChangeTextDocumentParams): LanguageServerError | undefined {
    const current = this.documents.get(params.textDocument.uri);
    if (!current) return error(LSP_ERROR_CODES.invalidParams, tr("steel-document-not-open", { uri: params.textDocument.uri }));
    const latest = params.contentChanges.at(-1);
    if (!latest) return error(LSP_ERROR_CODES.invalidParams, tr("steel-full-document-change-required"));
    this.documents.set(current.uri, {
      ...current,
      version: params.textDocument.version,
      text: latest.text,
      context: params.context ?? current.context,
    });
    return undefined;
  }

  didClose(params: DidCloseTextDocumentParams): void {
    this.documents.delete(params.textDocument.uri);
  }

  /** Return the editor-facing view over the same document used by LSP requests. */
  analyzeDocument(uri: string, cursorPosition = 0): SteelDocumentAnalysis | LanguageServerError {
    const document = this.documents.get(uri);
    if (!document) return error(LSP_ERROR_CODES.invalidParams, tr("steel-document-not-open", { uri }));
    return analyzeSteelDocument(document.text, cursorPosition, document.context);
  }

  completion(params: CompletionParams): LspCompletionList | LanguageServerError {
    const document = this.documents.get(params.textDocument.uri);
    if (!document) return error(LSP_ERROR_CODES.invalidParams, tr("steel-document-not-open", { uri: params.textDocument.uri }));
    const cursor = lspPositionToOffset(document.text, params.position);
    const analysis = this.analyzeDocument(params.textDocument.uri, cursor);
    if ("code" in analysis && "message" in analysis) return analysis;
    return { isIncomplete: false, items: analysis.completions.map((item) => steelCompletionToLsp(document.text, item)) };
  }

  semanticTokensFull(params: SemanticTokensParams): LspSemanticTokens | LanguageServerError {
    const document = this.documents.get(params.textDocument.uri);
    if (!document) return error(LSP_ERROR_CODES.invalidParams, tr("steel-document-not-open", { uri: params.textDocument.uri }));
    const analysis = this.analyzeDocument(params.textDocument.uri);
    if ("code" in analysis && "message" in analysis) return analysis;
    return { data: encodeSteelSemanticTokens(document.text, analysis.tokens) };
  }

  diagnostic(params: DocumentDiagnosticParams): LspDocumentDiagnosticReport | LanguageServerError {
    const document = this.documents.get(params.textDocument.uri);
    if (!document) return error(LSP_ERROR_CODES.invalidParams, tr("steel-document-not-open", { uri: params.textDocument.uri }));
    const analysis = this.analyzeDocument(params.textDocument.uri);
    if ("code" in analysis && "message" in analysis) return analysis;
    return { kind: "full", items: analysis.diagnostics.map((item) => steelDiagnosticToLsp(document.text, item)) };
  }

  shutdown(): null {
    this.shuttingDown = true;
    return null;
  }

  exit(): void {
    this.exited = true;
    this.documents.clear();
  }

  getDocument(uri: string): Readonly<SteelTextDocument> | undefined {
    const document = this.documents.get(uri);
    return document ? { ...document, context: { ...document.context } } : undefined;
  }

  handleRequest(request: SteelLanguageServerRequest): SteelLanguageServerResponse {
    if (request.method !== "initialize" && !this.initialized) {
      return { id: request.id, error: error(LSP_ERROR_CODES.serverNotInitialized, tr("steel-language-server-not-initialized")) };
    }
    if (this.exited || (this.shuttingDown && request.method !== "shutdown")) {
      return { id: request.id, error: error(LSP_ERROR_CODES.invalidParams, tr("steel-language-server-shutting-down")) };
    }
    let result: SteelLanguageServerResult | LanguageServerError;
    switch (request.method) {
      case "initialize":
        result = this.initialize((request.params ?? {}) as InitializeParams);
        break;
      case "textDocument/completion":
        result = this.completion(request.params as CompletionParams);
        break;
      case "textDocument/semanticTokens/full":
        result = this.semanticTokensFull(request.params as SemanticTokensParams);
        break;
      case "textDocument/diagnostic":
        result = this.diagnostic(request.params as DocumentDiagnosticParams);
        break;
      case "shutdown":
        result = this.shutdown();
        break;
      default:
        return { id: request.id, error: error(LSP_ERROR_CODES.methodNotFound, tr("steel-method-not-found", { method: request.method })) };
    }
    if (result && "code" in result && "message" in result) return { id: request.id, error: result };
    return { id: request.id, result };
  }

  handleNotification(notification: SteelLanguageServerNotification): NotificationResult {
    if (notification.method !== "exit" && !this.initialized) {
      return { handled: false, error: error(LSP_ERROR_CODES.serverNotInitialized, tr("steel-language-server-not-initialized")) };
    }
    switch (notification.method) {
      case "textDocument/didOpen":
        this.didOpen(notification.params as DidOpenTextDocumentParams);
        return { handled: true };
      case "textDocument/didChange": {
        const changeError = this.didChange(notification.params as DidChangeTextDocumentParams);
        return changeError ? { handled: false, error: changeError } : { handled: true };
      }
      case "textDocument/didClose":
        this.didClose(notification.params as DidCloseTextDocumentParams);
        return { handled: true };
      case "exit":
        this.exit();
        return { handled: true };
      default:
        return { handled: false, error: error(LSP_ERROR_CODES.methodNotFound, tr("steel-method-not-found", { method: notification.method })) };
    }
  }
}
