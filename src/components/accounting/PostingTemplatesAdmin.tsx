import { useCallback, useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError } from "@/i18n";
import { accountingTables } from "@/lib/accountingWorkspace";
import { POSTING_TEMPLATES_TABLE, postingTemplatesFromHits, type PostingTemplateSummary } from "@/lib/postingTemplates";
import { PostingTemplateEditor } from "@/components/accounting/PostingTemplateEditor";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { LoadingStatus } from "@/components/layout/LoadingStatus";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type PostingTableTemplates = { table: string; templates: PostingTemplateSummary[] };

export function PostingTemplatesAdmin({ profile }: { profile: string }) {
  const [tables, setTables] = useState<PostingTableTemplates[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [details, catalog] = await Promise.all([api.getProfileDetails(profile), api.getTableCatalog(profile)]);
      const posting = accountingTables(details, profile).filter((table) => table.kind === "posting");
      setTables(await Promise.all(posting.map(async ({ name }) => {
        const target = (catalog.tables ?? []).find((candidate: { name: string }) => candidate.name === name);
        if (!target) throw new Error(`Table ${name} is not in the catalog`);
        const response = await api.searchTableByColumn(profile, POSTING_TEMPLATES_TABLE, "target_table_id", String(target.id), 200);
        return { table: name, templates: postingTemplatesFromHits(response.hits ?? []) };
      })));
    } catch (cause) { setError(translateError(cause)); } finally { setLoading(false); }
  }, [profile]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <LoadingStatus label={tr("msg-loading")} />;
  return <div className="space-y-4">
    {error && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>}
    {!error && tables.length === 0 && <p className="text-sm text-muted-foreground">{tr("posting-templates-admin-none")}</p>}
    {tables.map(({ table, templates }) => <Card key={table}>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{table}</CardTitle>
        <PostingTemplateEditor profile={profile} table={table} disabled={false} onSaved={() => void load()} />
      </CardHeader>
      <CardContent>
        {templates.length === 0
          ? <p className="text-sm text-muted-foreground">{tr("posting-template-none")}</p>
          : <ul className="grid gap-1 text-sm">{templates.map((template) => <li key={template.id}>{template.name}</li>)}</ul>}
      </CardContent>
    </Card>)}
  </div>;
}
