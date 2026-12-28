import { useEffect, useState } from "react";
import { translate as tr, translateError } from "@/i18n";
import { enabledModulesInTree } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { useModuleTree } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";
import { connectApi } from "../api";
import { startsFrom } from "./startsFrom";

// An import saves its rows without starting the connections that follow every other save.
export function ImportNotice({ profile, table }: { profile: string; table: string }) {
  const tree = useModuleTree(profile);
  const [result, setResult] = useState<{ names?: string; error?: string }>({});
  useEffect(() => {
    setResult({});
    if (!tree || !table) return;
    const global = profile === workspaceSharedProfile(tree);
    // Every year can follow a shared table.
    const years = (global ? Object.keys(tree.enabled_modules ?? {}) : [profile])
      .filter(year => enabledModulesInTree(tree, year).includes("connect_tables"));
    let active = true;
    void Promise.all(years.map(year => connectApi.list(year))).then(lists => {
      const started = lists.flatMap(({ connections }) => connections).filter(item => startsFrom(item, table, global));
      if (active) setResult({ names: [...new Set(started.map(({ name }) => name))].join(", ") });
    }, cause => {
      if (active) setResult({ error: translateError(cause) });
    });
    return () => { active = false; };
  }, [tree, profile, table]);
  if (result.error) return <ErrorAlert>{result.error}</ErrorAlert>;
  return result.names ? <FeedbackAlert tone="warning">{tr("import-automatic-steps", { names: result.names })}</FeedbackAlert> : null;
}
