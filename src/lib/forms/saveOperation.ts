export type SaveOperation = { id: string; created_at: string };

// The server refuses operations older than 24 hours.
const MAX_AGE_MS = 23 * 60 * 60 * 1000;

// A draft keeps one key until it is saved: a repeat returns the row a lost reply left behind,
// and a repeat with edited data is rejected, so redoing a save cannot duplicate the row.
export function saveOperation(previous: SaveOperation | undefined, now = Date.now()): SaveOperation {
  if (previous && now - Date.parse(previous.created_at) < MAX_AGE_MS) return previous;
  return { id: crypto.randomUUID(), created_at: new Date(now).toISOString() };
}
