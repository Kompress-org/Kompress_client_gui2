/** These pages show the selected profile, but remember another one or its details in their address. */
const RESET_PAGES = ["/admin", "/accounting", "/analytics"];
/** Which part of a page is open means the same in every profile. All other parameters belong to the old one. */
const KEPT_PARAMS = ["section"];

/** Where the page goes once another profile is selected. Undefined when its address does not depend on the profile. */
export function addressForNewProfile({ pathname, search }: { pathname: string; search: string }): string | undefined {
  const params = new URLSearchParams(search);
  if (!params.has("profile") && !RESET_PAGES.includes(pathname)) return undefined;
  const kept = new URLSearchParams([...params].filter(([name]) => KEPT_PARAMS.includes(name))).toString();
  return kept ? `${pathname}?${kept}` : pathname;
}
