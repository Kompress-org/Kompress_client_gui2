import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useWorkspace } from "@/stores/app";
import DesignPage from "@/pages/DesignPage";

export default function DataEntrySettingsPage() {
  const [params] = useSearchParams();
  const setSelectedTable = useWorkspace((state) => state.setSelectedTable);
  const profile = params.get("profile");
  const table = params.get("table");
  const selection = JSON.stringify([profile, table]);
  const [loadedSelection, setLoadedSelection] = useState("");

  useEffect(() => {
    if (profile && table) setSelectedTable(table, profile);
    setLoadedSelection(selection);
  }, [profile, table, selection, setSelectedTable]);

  if (loadedSelection !== selection) return null;
  return <DesignPage key={selection} initialTab="data-entry" />;
}
