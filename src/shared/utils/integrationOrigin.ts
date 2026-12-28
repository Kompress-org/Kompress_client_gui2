/** Credentials can also occur in URL paths, query strings and fragments. */
export function integrationOrigin(endpoint: string): string {
  if (!/^https?:\/\/[^/\\]/i.test(endpoint.trim())) return "";
  try {
    const url = new URL(endpoint);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // Never echo an unparseable address in a confirmation.
  }
  return "";
}
