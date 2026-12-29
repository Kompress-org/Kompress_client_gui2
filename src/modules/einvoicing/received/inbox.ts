import { create } from "zustand";
import { isCanonicalDate } from "@/shared/temporal/temporal";
import { einvoicingApi, InboxView, type InboxCounts, type ReceivedDocument, type ReceivedQuery } from "../api";
import { hasProblem, needsYear } from "./state";

export type InboxFilter = { text: string; from: string; to: string };
/** `rows` were loaded and `top` was the scroll place when the person left the list. */
type Place = { rows: number; top: number };
type Inbox = {
  /** The account and the shared profile this list belongs to. */
  scope: string;
  profile: string;
  channel: string;
  filter: InboxFilter;
  /** Missing until the list has looked what waits for the person. */
  view?: InboxView;
  /** Left by a page opened from the list and used up when the list opens again. */
  place?: Place;
};

export const emptyFilter: InboxFilter = { text: "", from: "", to: "" };
const fresh: Inbox = { scope: "", profile: "", channel: "", filter: emptyFilter, view: undefined, place: undefined };
/** The view, the filter and the place in the received list, kept while another page is open. */
export const useInbox = create<Inbox>(() => fresh);

/** Goes on where the person left for a page of the list, otherwise starts anew. */
export function openInbox(scope: string, profile: string) {
  const kept = useInbox.getState();
  if (kept.scope !== scope || !kept.place) useInbox.setState({ ...fresh, scope, profile });
}
export function keptChannel(scope: string) {
  const { scope: kept, place, channel } = useInbox.getState();
  return kept === scope && place ? channel : "";
}
/** Everything ever received on one connection to a postman, also when the list is not open yet. */
export function showChannel(scope: string, profile: string, channel: string) {
  useInbox.setState({ scope, profile, channel, filter: emptyFilter, view: InboxView.All, place: { rows: 0, top: 0 } });
}

/** What the filter asks for. A date that is still being typed is left out. */
export function appliedFilter({ text, from, to }: InboxFilter): InboxFilter {
  const day = (value: string) => isCanonicalDate(value) ? value : "";
  return { text: text.trim(), from: day(from), to: day(to) };
}
export function hasFilter(channel: string, filter: InboxFilter) {
  return !!channel || Object.values(appliedFilter(filter)).some(Boolean);
}

/** Without a year nobody can tell what is missing, so everything is shown. */
export function shownView(view: InboxView, year: string) {
  return needsYear(view) && !year ? InboxView.All : view;
}

type Listed = Pick<Inbox, "profile" | "channel" | "filter"> & { year: string };
export function receivedQuery({ profile, channel, filter, year }: Listed, view: InboxView, before = "0"): ReceivedQuery {
  const { text, from, to } = appliedFilter(filter);
  return { profile_name: profile, channel, before_id: before, text, received_from: from, received_to: to, view: shownView(view, year), year };
}

/** The first page of the view. Without one it opens on what is not finished, then on what waits for a decision, and else on everything. */
export async function openPage(inbox: Listed, view?: InboxView) {
  const read = async (view: InboxView) => ({ view, page: await einvoicingApi.einvoicingReceived(receivedQuery(inbox, view)) });
  if (view !== undefined || !inbox.year) return read(view ?? InboxView.All);
  const open = await read(InboxView.NotFinished);
  if (open.page.documents.length) return open;
  return read(open.page.counts?.to_approve ? InboxView.ToApprove : InboxView.All);
}

/**
 * Whether no table of the year can point to a received invoice. Then nothing ever counts as open, which does not mean that everything is
 * done. A document that arrived whole always has something to link otherwise.
 */
export async function hasNoLinks({ profile, year }: Pick<Listed, "profile" | "year">) {
  if (!year) return false;
  const { documents } = await einvoicingApi.einvoicingReceived(receivedQuery({ profile, year, channel: "", filter: emptyFilter }, InboxView.All));
  return documents.some(item => !hasProblem(item) && item.checklist?.total === 0);
}

export function viewCount(view: InboxView, counts: InboxCounts | null) {
  switch (view) {
    case InboxView.All: return counts?.all;
    case InboxView.NotFinished: return counts?.not_finished ?? undefined;
    case InboxView.ToApprove: return counts?.to_approve ?? undefined;
    case InboxView.Approved: return counts?.approved;
    case InboxView.Rejected: return counts?.rejected;
    case InboxView.Problem: return counts?.problem;
  }
}

/**
 * The next document that is not finished, in the order and with the filter of the list. After the last one it goes on from the top, so
 * nothing newer is left out. The server says what is open, so it also finds a document the list has not loaded.
 */
export async function nextUnfinished(profile: string, year: string, current: { channel: string; id: string }): Promise<ReceivedDocument | undefined> {
  if (!year) return undefined;
  const { profile: kept, channel, filter } = useInbox.getState();
  const inbox = { profile, year, ...kept === profile ? { channel, filter } : { channel: "", filter: emptyFilter } };
  for (const before of [current.id, "0"]) {
    const { documents } = await einvoicingApi.einvoicingReceived(receivedQuery(inbox, InboxView.NotFinished, before));
    const next = documents.find(({ id }) => id !== current.id);
    if (next) return next;
  }
  return undefined;
}
