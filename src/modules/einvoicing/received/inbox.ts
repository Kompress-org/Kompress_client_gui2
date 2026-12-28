import { create } from "zustand";
import { connectApi } from "@/modules/connect_tables/api";
import { sourceState } from "@/modules/connect_tables/review/sourceState";
import { isCanonicalDate } from "@/shared/temporal/temporal";
import { einvoicingApi, InboxView, type InboxCounts, type ReceivedDocument, type ReceivedQuery, type ReviewScope } from "../api";

export type InboxFilter = { text: string; from: string; to: string };
/** `rows` were loaded and `top` was the scroll place when the person left the list. */
type Place = { rows: number; top: number };
type Inbox = {
  /** The account and the shared profile this list belongs to. */
  scope: string;
  profile: string;
  channel: string;
  filter: InboxFilter;
  /** Missing until the list has looked whether something waits for the import. */
  view?: InboxView;
  /** Which of several connections the person works with. */
  connection: string;
  review: ReviewScope | null;
  /** Left by a page opened from the list and used up when the list opens again. */
  place?: Place;
};

export const emptyFilter: InboxFilter = { text: "", from: "", to: "" };
const fresh: Inbox = { scope: "", profile: "", channel: "", filter: emptyFilter, view: undefined, connection: "", review: null, place: undefined };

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

/** Without a connection nothing can wait for the import. */
export function shownView(view: InboxView, review: ReviewScope | null) {
  return view === InboxView.ToImport && !review ? InboxView.All : view;
}

export function receivedQuery({ profile, channel, filter, review }: Pick<Inbox, "profile" | "channel" | "filter" | "review">,
  view: InboxView, before = "0"): ReceivedQuery {
  const { text, from, to } = appliedFilter(filter);
  return {
    profile_name: profile, channel, before_id: before, text, received_from: from, received_to: to,
    view: shownView(view, review), review,
  };
}

export async function readPage(query: ReceivedQuery) {
  try {
    return await einvoicingApi.einvoicingReceived(query);
  } catch (cause) {
    if (!query.review || query.view === InboxView.ToImport) throw cause;
    // Here the connection only adds one count. A connection deleted meanwhile must not hide the invoices.
    return einvoicingApi.einvoicingReceived({ ...query, review: null });
  }
}

/** The first page of the view. Without one it opens on what waits for the import, and on everything when nothing does. */
export async function openPage(inbox: Parameters<typeof receivedQuery>[0], view?: InboxView) {
  if (view === undefined && inbox.review) {
    const page = await readPage(receivedQuery(inbox, InboxView.ToImport)).catch(() => null);
    if (page?.documents.length) return { view: InboxView.ToImport, page };
  }
  const shown = view ?? InboxView.All;
  return { view: shown, page: await readPage(receivedQuery(inbox, shown)) };
}

export function viewCount(view: InboxView, counts: InboxCounts | null) {
  switch (view) {
    case InboxView.All: return counts?.all;
    case InboxView.ToImport: return counts?.to_import ?? undefined;
    case InboxView.ToApprove: return counts?.to_approve;
    case InboxView.Rejected: return counts?.rejected;
    case InboxView.Problem: return counts?.problem;
  }
}

/** The first of the documents that still waits in the review, in the order of the list. */
async function firstWaiting(documents: ReceivedDocument[], { profile, connection }: ReviewScope) {
  const ids = documents.flatMap(item => item.record_id ? Number(item.record_id) : []);
  if (!ids.length) return undefined;
  const { sources } = await connectApi.sources(profile, connection, { ids });
  // As the server's TO_IMPORT, a document of another year does not wait here.
  const waiting = new Set(sources.filter(source => !source.other_year && ["waiting", "partial"].includes(sourceState(source).kind))
    .map(source => String(source.id)));
  return documents.find(item => item.record_id && waiting.has(item.record_id));
}

/**
 * The next document to import after the current one, in the order, the view and the filter of the list.
 * It asks the server, so it also finds a document the list has not loaded yet and skips one imported meanwhile.
 */
export async function nextWaiting(current: { channel: string; id: string }): Promise<ReceivedDocument | undefined> {
  const inbox = useInbox.getState();
  const { review, view = InboxView.ToImport } = inbox;
  if (!inbox.profile || !review) return undefined;
  // "All" holds everything, so the server can pick the waiting ones by itself.
  const asked = view === InboxView.All ? InboxView.ToImport : view;
  let before = current.id;
  do {
    const page = await einvoicingApi.einvoicingReceived(receivedQuery(inbox, asked, before));
    const next = asked === InboxView.ToImport ? page.documents[0] : await firstWaiting(page.documents, review);
    if (next) return next;
    before = page.next_before_id;
  } while (before !== "0");
  return undefined;
}
