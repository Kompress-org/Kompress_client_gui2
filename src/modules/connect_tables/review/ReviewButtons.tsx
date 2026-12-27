import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { useWorkspace } from "@/workspace/store";
import { useModuleTree } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { useConnections } from "./useConnections";

export function useReviewNames(sourceProfile: string, table: string, active: boolean) {
  const year = useWorkspace(state => state.selectedProfile);
  const tree = useModuleTree(year);
  const enabled = tree && enabledModulesInTree(tree, year).includes("connect_tables");
  const global = sourceProfile === workspaceSharedProfile(tree);
  const { connections } = useConnections(active && enabled && (global || sourceProfile === year) ? year : "");
  return connections?.filter(({ source }) => source.global === global && source.name === table)
    .map(connection => connection.name) ?? [];
}

export function ReviewButtons({ names, source, onOpen, disabled }: {
  names: string[]; source: string; onOpen: (route: string) => void; disabled?: boolean;
}) {
  return names.map(connection => <Button key={connection} type="button" size="sm" variant="outline"
    className="h-auto min-h-8 max-w-full whitespace-normal text-left [overflow-wrap:anywhere]" disabled={disabled}
    onClick={() => onOpen(`/connect-tables?${new URLSearchParams({ connection, source })}`)}>
    <ArrowLeftRight /><bdi>{connection}</bdi>
  </Button>);
}
