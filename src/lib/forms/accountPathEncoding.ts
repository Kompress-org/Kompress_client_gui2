export type AccountPathEncoding = "segments";

export function displayAccountPath(value: string, encoding?: AccountPathEncoding): string {
  if (encoding !== "segments" || !value) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((segment) => typeof segment === "string") ? parsed.join("/") : value;
  } catch { return value; }
}

export function storeAccountPath(value: string, encoding?: AccountPathEncoding): string {
  if (encoding !== "segments" || !value.trim()) return value;
  return JSON.stringify(value.trim().split("/"));
}
