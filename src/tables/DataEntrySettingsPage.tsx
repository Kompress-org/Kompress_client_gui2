import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { useWorkspace } from "@/workspace/store";
import DesignPage from "@/tables/DesignPage";

export default function DataEntrySettingsPage() {
  const [params] = useSearchParams();
  const selectedTable = useWorkspace((state) => state.selectedTable);
  const selectedProfile = useWorkspace((state) => state.selectedProfileForTable);
  const activeProfile = useWorkspace((state) => state.selectedProfile);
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

  // Showing the selected table instead would name one table and change another.
  if (profile && !inActiveProfile(profile, activeProfile)) return <Navigate to="/tables" replace />;
  if (profile && table && loadedSelection !== selection && (selectedTable !== table || selectedProfile !== profile)) return null;
  return <DesignPage key={selection} initialTab="data-entry" />;
}
