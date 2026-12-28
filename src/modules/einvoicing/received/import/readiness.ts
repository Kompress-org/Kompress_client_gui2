import type { Connection } from "@/modules/connect_tables/api";
import type { SourceState } from "@/modules/connect_tables/review/sourceState";
import type { ReceivedDocument } from "../../api";

export type Review = { connection: Connection; state: SourceState };
/** What is known so far. A part that is still being read is undefined, so it is never taken for a missing one. */
export type Facts = {
  /** `null` when there is no such document. */
  item?: ReceivedDocument | null;
  /** Whether a year is chosen, or only the profile shared by all years. */
  year: boolean;
  /** Whether Connect tables is on in the chosen year. */
  enabled?: boolean;
  /** The connections of the year that start from received invoices. */
  connections?: Connection[];
  /** Those of them that take this document. */
  reviews?: Review[];
};
/** The first thing that has to be solved before the invoice can be written into the person's own tables. */
export type Obstacle = { kind: "missing" | "notFetched" | "unfinished" | "refused" | "noYear" | "moduleOff" | "noConnection" | "notTaken" }
  | { kind: "taken"; year: string };
export type Readiness = Obstacle | { kind: "loading" } | { kind: "ready"; reviews: Review[] };

export function readiness({ item, year, enabled, connections, reviews }: Facts): Readiness {
  if (item === undefined) return { kind: "loading" };
  if (!item) return { kind: "missing" };
  if (item.not_fetched) return { kind: "notFetched" };
  if (!item.record_id) return { kind: item.settled ? "refused" : "unfinished" };
  if (enabled === undefined) return { kind: "loading" };
  if (!enabled) return { kind: year ? "moduleOff" : "noYear" };
  if (!connections) return { kind: "loading" };
  if (!connections.length) return { kind: "noConnection" };
  if (!reviews) return { kind: "loading" };
  if (!reviews.length) return { kind: "notTaken" };
  const open = reviews.filter(({ state }) => state.kind !== "takenBy");
  if (open.length) return { kind: "ready", reviews: open };
  const [{ state }] = reviews;
  return { kind: "taken", year: state.kind === "takenBy" ? state.year : "" };
}

/** The connection the person chose, or else the first one that still waits. */
export function chosenReview(reviews: Review[], name: string): Review {
  return reviews.find(({ connection }) => connection.name === name)
    ?? reviews.find(({ state }) => state.kind !== "done") ?? reviews[0];
}
