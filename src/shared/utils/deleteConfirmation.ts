export function normalizeDeleteConfirmation(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9._]/g, "");
}

export function reportDeleteConfirmation(title: string): string {
  const words = title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}+/gu) ?? [];
  return words.slice(0, 2).join("-").slice(0, 24).replace(/-$/, "") || "report";
}
