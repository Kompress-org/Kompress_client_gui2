/** These pages remember another profile or details of the selected one in their address, not always with its name. */
const RESET_PAGES = ["/admin", "/accounting", "/analytics", "/connect-tables"];
/** Which part of a page is open means the same in every profile. All other parameters belong to the old one. */
const KEPT_PARAMS = ["section"];

/** Where the page goes once another profile is selected. Undefined when its address does not depend on the profile. */
export function addressForNewProfile({ pathname, search }: { pathname: string; search: string }): string | undefined {
  const params = new URLSearchParams(search);
  if (!params.has("profile") && !RESET_PAGES.includes(pathname)) return undefined;
  const kept = new URLSearchParams([...params].filter(([name]) => KEPT_PARAMS.includes(name))).toString();
  return kept ? `${pathname}?${kept}` : pathname;
}

/**
 * Where Back or Forward goes instead when the address belongs to a profile the person has left. `before` is the profile
 * selected when that address was first shown. An address that names another profile on purpose stays while `before` is selected.
 */
export function staleAddress(location: { pathname: string; search: string }, before: string | undefined, selected: string): string | undefined {
  if (!before || before === selected || new URLSearchParams(location.search).get("profile") === selected) return undefined;
  const address = addressForNewProfile(location);
  return address === location.pathname + location.search ? undefined : address;
}
