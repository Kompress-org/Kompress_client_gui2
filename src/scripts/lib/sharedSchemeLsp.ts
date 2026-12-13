import { LSPClient, hoverTooltips, serverDiagnostics, signatureHelp } from "@codemirror/lsp-client";
import { connectSchemeLsp } from "./schemeLspTransport";
import { createSharedSchemeLsp } from "./sharedSchemeLspCore";

export type { SchemeLspHandle, SchemeLspState, SchemeLspStatus } from "./sharedSchemeLspCore";

function sanitizeHtmlAsPlainText(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  const text = document.createElement("span");
  text.textContent = template.content.textContent ?? "";
  return text.innerHTML;
}

export const sharedSchemeLsp = createSharedSchemeLsp<LSPClient>({
  connect: connectSchemeLsp,
  createClient: () => new LSPClient({
    timeout: 10000,
    // Keep server documentation as plain text instead of inserting arbitrary HTML.
    sanitizeHTML: sanitizeHtmlAsPlainText,
    extensions: [hoverTooltips(), signatureHelp(), serverDiagnostics()],
  }),
});
