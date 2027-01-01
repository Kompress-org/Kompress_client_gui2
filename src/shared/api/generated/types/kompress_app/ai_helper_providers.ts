// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type ConnectionTestResult = {
  ok: boolean;
  message: string;
  model: string;
  latency_ms: number;
};

export type ModelInfo = {
  id: string;
  label: string;
};
