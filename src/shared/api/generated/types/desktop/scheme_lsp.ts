// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type LspEvent = { kind: "message"; value: string } | { kind: "closed"; value: string };
