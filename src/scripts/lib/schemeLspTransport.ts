import { Channel, invoke } from "@tauri-apps/api/core";
import type { Transport } from "@codemirror/lsp-client";
import { translateError } from "@/i18n";

type LspEvent = { kind: "message" | "closed"; value: string };

export async function connectSchemeLsp(onError: (message: string) => void): Promise<Transport & { close(): void }> {
  const handlers = new Set<(message: string) => void>();
  const buffered: string[] = [];
  const events = new Channel<LspEvent>();
  let closed = false;
  let session: number | undefined;
  let pending = Promise.resolve();
  const close = () => {
    if (closed) return;
    closed = true;
    handlers.clear();
    buffered.length = 0;
    if (session !== undefined) void invoke("stop_scheme_lsp", { sessionId: session }).catch(() => {});
  };
  events.onmessage = (event) => {
    if (closed) return;
    if (event.kind === "closed") {
      onError(translateError(event.value));
      close();
    } else if (!handlers.size) {
      buffered.push(event.value);
    } else {
      for (const handler of handlers) handler(event.value);
    }
  };
  session = await invoke<number>("start_scheme_lsp", { events });
  if (closed) void invoke("stop_scheme_lsp", { sessionId: session }).catch(() => {});
  return {
    send(message) {
      if (closed) throw new Error("Scheme language server is disconnected");
      pending = pending.then(async () => {
        if (!closed) await invoke("send_scheme_lsp", { sessionId: session, message });
      }).catch((cause) => {
        if (!closed) onError(translateError(cause));
        close();
      });
    },
    subscribe(handler) {
      handlers.add(handler);
      for (const message of buffered.splice(0)) handler(message);
    },
    unsubscribe(handler) { handlers.delete(handler); },
    close,
  };
}
