import type { Connection } from "../api";
import { useYearConnections } from "../useYearConnections";

const follows = ({ follow }: Connection) => !!follow;

/** The connections of the open year that run by themselves. They only add a mark. */
export function useFollowingConnections(active: boolean): Connection[] {
  return useYearConnections(active, follows);
}
