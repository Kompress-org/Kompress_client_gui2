import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useWorkspace } from "@/workspace/store";
import DesignPage from "@/tables/DesignPage";

export default function DataEntrySettingsPage() {
  const [params] = useSearchParams();
  const selectedTable = useWorkspace((state) => state.selectedTable);
  const selectedProfile = useWorkspace((state) => state.selectedProfileForTable);
  const profile = params.get("profile");
  const table = params.get("table");
  const selection = JSON.stringify([profile, table]);
  const [loadedSelection, setLoadedSelection] = useState("");

  useEffect(() => {
    const workspace = useWorkspace.getState();
    if (profile && table && (workspace.selectedTable !== table || workspace.selectedProfileForTable !== profile)) {
      workspace.setSelectedTable(table, profile);
    }
    setLoadedSelection(selection);
  }, [profile, table, selection]);

  if (profile && table && loadedSelection !== selection && (selectedTable !== table || selectedProfile !== profile)) return null;
  return <DesignPage key={selection} initialTab="data-entry" />;
}
