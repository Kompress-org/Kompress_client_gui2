export type EmptyRecordPage = "catalog" | "waiting";

/** What the record page shows without an open tab. */
export function emptyRecordPage({ routeActive, restored, pending, catalogShown }: {
  routeActive: boolean;
  /** The remembered table has been asked for, so no tab is still about to open by itself. */
  restored: boolean;
  /** A tab is being opened or closed. */
  pending: boolean;
  /** The catalog is already on screen. */
  catalogShown: boolean;
}): EmptyRecordPage {
  // Hidden behind another page, the catalog would only repeat the requests of the Tables page.
  if (!routeActive) return "waiting";
  // The catalog stays until the table chosen in it has opened, instead of flashing an empty page.
  return catalogShown || (restored && !pending) ? "catalog" : "waiting";
}
