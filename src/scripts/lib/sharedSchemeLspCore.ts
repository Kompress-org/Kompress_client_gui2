export type SchemeLspStatus = "steel-lsp-connecting" | "steel-lsp-connected" | "steel-lsp-unavailable";

export type SchemeLspTransportLike = {
  send(message: string): void;
  subscribe(handler: (message: string) => void): void;
  unsubscribe(handler: (message: string) => void): void;
  close(): void;
};

export type SchemeLspClientLike = {
  initializing: Promise<unknown>;
  connect(transport: SchemeLspTransportLike): unknown;
  disconnect(): void;
  plugin(fileURI: string, languageID?: string): unknown;
};

export type SchemeLspState<C = SchemeLspClientLike> = {
  status: SchemeLspStatus;
  client: C | null;
  error: string;
};

export type SchemeLspHandle = {
  release(): void;
  retry(): void;
};

export type SharedSchemeLspDeps<C extends SchemeLspClientLike> = {
  connect: (onError: (message: string) => void) => Promise<SchemeLspTransportLike>;
  createClient: () => C;
};

/**
 * Shares a single `steel-language-server` session across every mounted `SteelEditor`.
 * The subprocess starts on first mount, stays alive while any editor is open, and
 * closes when the last editor unmounts.
 */
export function createSharedSchemeLsp<C extends SchemeLspClientLike>(deps: SharedSchemeLspDeps<C>) {
  const listeners = new Set<(state: SchemeLspState<C>) => void>();
  let state: SchemeLspState<C> = { status: "steel-lsp-connecting", client: null, error: "" };
  let activeTransport: SchemeLspTransportLike | null = null;
  let activeClient: C | null = null;
  let started = false;
  let epoch = 0;

  function notify() {
    for (const listener of listeners) listener(state);
  }

  function teardown() {
    epoch += 1;
    started = false;
    const client = activeClient;
    const transport = activeTransport;
    activeClient = null;
    activeTransport = null;
    client?.disconnect();
    transport?.close();
  }

  function fail(runEpoch: number, message: string) {
    if (runEpoch !== epoch) return;
    const client = activeClient;
    const transport = activeTransport;
    activeClient = null;
    activeTransport = null;
    started = false;
    client?.disconnect();
    transport?.close();
    state = { status: "steel-lsp-unavailable", client: null, error: message };
    notify();
  }

  function start() {
    if (started || listeners.size === 0) return;
    started = true;
    const runEpoch = ++epoch;
    state = { status: "steel-lsp-connecting", client: null, error: "" };
    notify();

    void deps.connect((message) => fail(runEpoch, message)).then(async (transport) => {
      if (runEpoch !== epoch || listeners.size === 0) {
        transport.close();
        return;
      }
      activeTransport = transport;
      const client = deps.createClient();
      activeClient = client;
      client.connect(transport);
      await client.initializing;
      if (runEpoch !== epoch || listeners.size === 0) {
        if (activeClient === client) activeClient = null;
        if (activeTransport === transport) activeTransport = null;
        client.disconnect();
        transport.close();
        return;
      }
      state = { status: "steel-lsp-connected", client, error: "" };
      notify();
    }).catch((cause) => {
      fail(runEpoch, String(cause));
    });
  }

  function acquire(listener: (next: SchemeLspState<C>) => void): SchemeLspHandle {
    listeners.add(listener);
    if (listeners.size === 1 && !started) {
      start();
    } else {
      listener(state);
    }
    let released = false;
    return {
      release() {
        if (released) return;
        released = true;
        listeners.delete(listener);
        if (listeners.size === 0) {
          teardown();
          state = { status: "steel-lsp-connecting", client: null, error: "" };
        }
      },
      retry() {
        if (released) return;
        teardown();
        start();
      },
    };
  }

  return { acquire };
}
