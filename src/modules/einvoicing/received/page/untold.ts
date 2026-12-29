import { create } from "zustand";
import type { ReceivedDocument } from "../../api";
import { isApproved, rowKey } from "../state";

/** The last message of each invoice when telling the supplier failed after the approval was saved. */
const useKept = create<Record<string, string>>(() => ({}));
const lastMessage = ({ answer_summary }: ReceivedDocument) => JSON.stringify(answer_summary?.latest ?? null);

/**
 * The server keeps nothing of a message it could not even take over, so the program remembers it while it runs, also when the page is
 * closed. It is over once another message is there or a decision is saved.
 */
export const keepUntold = (item: ReceivedDocument) => useKept.setState({ [rowKey(item)]: lastMessage(item) });
export const forgetUntold = (item: ReceivedDocument) => useKept.setState(({ [rowKey(item)]: _, ...others }) => others, true);
export const isUntold = (item: ReceivedDocument, kept = useKept.getState()) => isApproved(item) && kept[rowKey(item)] === lastMessage(item);
export const useUntold = (item: ReceivedDocument) => useKept(kept => isUntold(item, kept));
