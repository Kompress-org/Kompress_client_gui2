let generation = 0;
let pending = 0;
let switching = false;
export function beginRequest() {
  if (switching) throw new Error("Connection is changing; wait for sign-in");
  pending += 1;
  const started = generation;
  return { check() { if (started !== generation) throw new Error("Response belongs to a previous connection"); }, finish() { pending -= 1; } };
}
export function beginSwitch() {
  if (switching || pending > 0) throw new Error("Wait for current requests to finish before switching connections");
  switching = true;
  generation += 1;
  return () => { switching = false; };
}
export function currentGeneration() { return generation; }
export function isCurrentGeneration(value: number) { return value === generation; }

export function advanceGeneration() { generation += 1; }
