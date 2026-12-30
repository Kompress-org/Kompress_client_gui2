import { lazy, Suspense, useState } from "react";
import { useAuth } from "@/auth/store";
import { useTranslation } from "@/i18n";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { useWorkspace } from "@/workspace/store";
import { MapDialog } from "./MapDialog";

const DefinitionGraph = lazy(() => import("./RecordMap").then(module => ({ default: module.DefinitionGraph })));

type Props = { profile: string; metadataProfile: string; table: string; onClose: () => void };

/** Mount the dialog immediately so Escape and Back stay inside the map while the graph loads. */
export function TableDefinitionMap({ profile, metadataProfile, table, onClose }: Props) {
  const { t } = useTranslation();
  const server = useAuth(state => state.serverId);
  const user = useAuth(state => state.userId);
  const schema = useWorkspace(state => state.schemaRevision);
  const [returnTo] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const [formulas, setFormulas] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <MapDialog table={table} definitionOnly hint={t("record-map-no-record")} formulas={formulas} onFormulas={setFormulas}
      returnTo={returnTo} onClear={selected ? () => setSelected(null) : undefined} onClose={onClose}>
      <Suspense fallback={<LoadingStatus className="p-3" label={t("app-loading")} />}>
        <DefinitionGraph key={JSON.stringify([server, user, schema, profile, metadataProfile, table])}
          profile={profile} metadataProfile={metadataProfile} table={table} formulas={formulas}
          selected={selected} onSelect={setSelected} />
      </Suspense>
    </MapDialog>
  );
}
