type Selection = { selectedProfile: string; selectedProfileForTable: string; selectedTable: string };

/**
 * Admin selects the table it shows only when it belongs to the profile the person works in, or to all of them. A table of
 * another profile stays in Admin's address, so the table tools and the next start never open on it unasked.
 */
export function selectsShownTable(shownProfile: string, selectedProfile: string): boolean {
  return !!selectedProfile && (shownProfile === selectedProfile || shownProfile === "global");
}

/** What the breadcrumbs name. On Admin the address decides, elsewhere the selected table. */
export function breadcrumbTarget({ pathname, search }: { pathname: string; search: string }, selection: Selection) {
  const selected = selection.selectedProfileForTable || selection.selectedProfile;
  const params = new URLSearchParams(pathname === "/admin" ? search : "");
  const profile = params.get("profile") || selected;
  const browsing = profile !== selected;
  return { profile, table: params.get("profile") && params.get("table") || (browsing ? "" : selection.selectedTable), browsing };
}
