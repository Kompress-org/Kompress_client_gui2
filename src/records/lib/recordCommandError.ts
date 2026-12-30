import type { ProtectedRecord } from "../protection/model.ts";

export type RecordCommandError = {
  record?: ProtectedRecord | null;
  kind?: string;
  code?: string | number;
  message?: string;
};

export function parseRecordCommandError(error: unknown): RecordCommandError | null {
  const object = typeof error === "object" && error !== null ? error as Record<string, unknown> : null;
  if (object && typeof object.kind === "string") return object as RecordCommandError;
  const raw = typeof error === "string" ? error : typeof object?.message === "string" ? object.message : "";
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed !== null ? parsed as RecordCommandError : null;
  } catch {
    return null;
  }
}
