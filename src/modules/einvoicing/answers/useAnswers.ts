import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReceivedDocument } from "../api";
import { createExchange, type Exchange, type ExchangeState } from "./exchange";
import type { Answers } from "./model";

export type AnswersOf = ExchangeState & Pick<Exchange, "read" | "record">;

/** Reads the answers in the background, so whatever stands around it opens at once from our own data. */
export function useAnswers(profile: string, { channel, id, answer_summary }: Pick<ReceivedDocument, "channel" | "id"> & Partial<ReceivedDocument>, update: (view: Answers) => void): AnswersOf {
  const latest = useRef(update);
  latest.current = update;
  const [exchange] = useState(() => createExchange({ profile_name: profile, channel, id }, view => latest.current(view)));
  const state = useSyncExternalStore(exchange.subscribe, exchange.current, exchange.current);
  // A postman without answers has nothing to tell. A message goes out in the background, so a new one is read when it is there.
  const offered = JSON.stringify(answer_summary ?? null);
  useEffect(() => {
    if (!answer_summary) return;
    exchange.open();
    void exchange.read();
    return () => exchange.close();
  }, [exchange, offered]);
  return { ...state, read: exchange.read, record: exchange.record };
}
