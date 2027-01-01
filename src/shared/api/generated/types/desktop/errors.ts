// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type CommandError = {
  kind: ErrorKind;
  code: number | null;
  reason: ErrorReason | null;
  message: string;
  message_key: string | null;
  args: Record<string, string> | null;
};

export type ErrorKind = "grpc" | "calculated-check" | "document-renderer-busy" | "row-stale" | "review-required" | "app";

export type ErrorReason = "calculated-check" | "computed-value-mismatch" | "account-not-found" | "row-stale" | "row-id-conflict" | "review-required" | "document-renderer-busy" | "profile-scope" | "import-contract-changed" | "import-contract-replaced" | "deletion-plan-invalid" | "unknown";
