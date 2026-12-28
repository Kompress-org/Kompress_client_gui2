import { useCallback, useEffect, useRef, useState } from "react";
import { recordsApi } from "@/records/api";
import { translate as tr, translateError } from "@/i18n";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { accountingTables } from "@/modules/accounting/lib/accountingWorkspace";
import { POSTING_TEMPLATES_TABLE, postingTemplatesFromHits, type PostingTemplateSummary } from "@/modules/accounting/lib/postingTemplates";
import { PostingTemplateEditor } from "@/modules/accounting/components/PostingTemplateEditor";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";

type PostingTableTemplates = { table: string; templates: PostingTemplateSummary[] };

export function PostingTemplatesAdmin({ profile }: { profile: string }) {
  const session = useWorkspaceSession();
  const [loaded, setLoaded] = useState<{ session: typeof session; profile: string; tables: PostingTableTemplates[] } | null>(null);
  const tables = loaded && loaded.session === session && loaded.profile === profile ? loaded.tables : [];
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const activeScope = useRef<{ session: typeof session; profile: string } | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const scope = activeScope.current;
    if (!session?.isCurrent() || !scope || scope.session !== session || scope.profile !== profile) return;
    const current = ++request.current;
    const isCurrent = () => activeScope.current === scope && current === request.current && session.isCurrent();
    setLoading(true); setError("");
    try {
      const [details, catalog] = await Promise.all([session.profileDetails(profile).fetch(), session.tableCatalog(profile).fetch()]);
      if (!isCurrent()) return;
      const posting = accountingTables(details, profile).filter((table) => table.kind === "posting");
      const next = await Promise.all(posting.map(async ({ name }) => {
        const target = catalog.find((candidate) => candidate.name === name);
        if (!target) throw new Error(`Table ${name} is not in the catalog`);
        const response = await recordsApi.searchTableByColumn(profile, POSTING_TEMPLATES_TABLE, "target_table_id", String(target.id), 200);
        return { table: name, templates: postingTemplatesFromHits(response.hits ?? []) };
      }));
      if (isCurrent()) setLoaded({ session, profile, tables: next });
    } catch (cause) { if (isCurrent()) setError(translateError(cause)); } finally { if (isCurrent()) setLoading(false); }
  }, [session, profile]);

  useEffect(() => {
    activeScope.current = { session, profile };
    setLoaded(null);
    void load();
    return () => { activeScope.current = null; };
  }, [session, profile, load]);

  if (!session || (loading && tables.length === 0)) return <LoadingStatus label={tr("msg-loading")} />;
  return <div className="space-y-4" aria-busy={loading}>
    {loading && <LoadingStatus className="sr-only" label={tr("msg-loading")} />}
    {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
    {!error && tables.length === 0 && <p className="text-sm text-muted-foreground">{tr("posting-templates-admin-none")}</p>}
    {tables.map(({ table, templates }) => <Card key={table}>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-base max-sm:break-words">{table}</CardTitle>
        <PostingTemplateEditor profile={profile} table={table} disabled={loading} onSaved={() => void load()} />
      </CardHeader>
      <CardContent>
        {templates.length === 0
          ? <p className="text-sm text-muted-foreground">{tr("posting-template-none")}</p>
          : <ul className="grid gap-1 text-sm">{templates.map((template) => <li key={template.id}>{template.name}</li>)}</ul>}
      </CardContent>
    </Card>)}
  </div>;
}
