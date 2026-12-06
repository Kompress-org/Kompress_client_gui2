import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(username: string): string {
  const parts = username
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    const a = parts[0]?.[0] ?? "";
    const b = parts[parts.length - 1]?.[0] ?? "";
    return (a + b).toUpperCase();
  }
  return (parts[0]?.slice(0, 2) ?? "").toUpperCase();
}

export function formatError(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  // Tauri invoke errors are strings
  try { return JSON.stringify(e); } catch { return String(e); }
}
