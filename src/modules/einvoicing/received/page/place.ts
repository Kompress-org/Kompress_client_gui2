import type { Checklist } from "../checklist/model";

/** Where the person left the page of an invoice. */
type Place = { key: string; checklist?: Checklist; top: number };
let left: Place | undefined;

/** The place on the page of the same invoice, so coming back from a record looks as if the person had never been away. */
export const placeOn = (key: string) => left?.key === key ? left : undefined;
export function leavePlace(place: Place) { left = place; }
/** The person went back to the list, so the invoice opens from the top the next time. */
export function forgetPlace() { left = undefined; }
