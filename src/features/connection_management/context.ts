import { translate as uiMessage } from "../../i18n";
let generation = 0;
let pending = 0;
let switching = false;
let committed = false;
let drained: (() => void) | null = null;
export function beginRequest() {
  if (switching) throw new Error("Connection is changing; wait for sign-in");
  pending += 1;
  const started = generation;
  let finished = false;
  return { check() { if (started !== generation) throw new Error("Response belongs to a previous connection"); }, finish() {
    if (finished) return;
    finished = true;
    pending -= 1;
    if (pending === 0) drained?.();
  } };
}
export async function beginSwitch(timeoutMs = 15_000) {
  if (switching) throw new Error(uiMessage("ui-final-cd756611e37e"));
  switching = true;
  try {
    if (pending > 0) await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { drained = null; reject(new Error("Current requests are still running. Wait for them to finish, then retry.")); }, timeoutMs);
      drained = () => { clearTimeout(timer); drained = null; resolve(); };
    });
  } catch (error) { switching = false; throw error; }
  return () => { switching = false; committed = false; };
}
export function isSwitching() { return switching; }
export function commitSwitch() { committed = true; advanceGeneration(); }
export function isSwitchCommitted() { return committed; }
export function currentGeneration() { return generation; }
export function isCurrentGeneration(value: number) { return value === generation; }

export function advanceGeneration() { generation += 1; }
