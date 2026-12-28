import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReceivedDocument } from "../api";
import { createExchange, Work, type Exchange, type ExchangeState } from "./exchange";
import type { Answers } from "./model";

export type AnswersOf = ExchangeState & Pick<Exchange, "current" | "read" | "send" | "record">;

/** Reads the answers in the background, so whatever stands around it opens at once from our own data. */
export function useAnswers(profile: string, { channel, id, answer_summary }: Pick<ReceivedDocument, "channel" | "id"> & Partial<ReceivedDocument>, update: (view: Answers) => void): AnswersOf {
  const latest = useRef(update);
  latest.current = update;
  const [exchange] = useState(() => createExchange({ profile_name: profile, channel, id }, view => latest.current(view)));
  const state = useSyncExternalStore(exchange.subscribe, exchange.current, exchange.current);
  // A postman without answers has nothing to tell.
  const offered = !!answer_summary;
  useEffect(() => {
    if (!offered) return;
    exchange.open();
    void exchange.read();
    return () => exchange.close();
  }, [exchange, offered]);
  return { ...state, current: exchange.current, read: exchange.read, send: exchange.send, record: exchange.record };
}

/** The last button of a dialog waits for the present state, everything else does not. */
export const isChecking = ({ view, work, error }: ExchangeState) => work === Work.Reading || !view && !error;
