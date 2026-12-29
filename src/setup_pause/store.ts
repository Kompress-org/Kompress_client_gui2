export type Pause = { kind: "paused"; administrator: string | null; since: string | null };
export type StreamStatus = Pause | { kind: "resync" };

export function createSetupPauseStore() {
  const listeners = new Set<() => void>();
  let latest: Pause | null = null;
  let visible: Pause | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function publish() {
    timer = undefined;
    if (visible === latest) return;
    visible = latest;
    for (const listener of listeners) listener();
  }

  function receive(event: StreamStatus | null) {
    latest = event?.kind === "paused" ? event : null;
    if (!latest || visible) {
      clearTimeout(timer);
      publish();
    } else {
      // Replacing a pause keeps the original delay.
      timer ??= setTimeout(publish, 1_000);
    }
  }

  return {
    receive,
    getSnapshot: () => visible,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const setupPause = createSetupPauseStore();
