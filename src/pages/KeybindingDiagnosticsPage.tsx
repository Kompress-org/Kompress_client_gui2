import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import type { SettingsResponse } from "@/lib/settings/config";
import { keybindingLabel, keybindingModeLabel } from "@/lib/keybindingLabels";
import { formatStep } from "@/lib/keybindings";
import { PageLayout } from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorAlert } from "@/components/layout/FeedbackAlert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function KeybindingDiagnosticsPage() {
  useTranslation();
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.getSettings().then((value) => {
      if (!cancelled) setSettings(value);
    }).catch((cause) => {
      if (!cancelled) setError(translateError(cause));
    });
    return () => { cancelled = true; };
  }, []);

  const report = settings?.keybindings;
  const query = search.trim().toLocaleLowerCase();
  const bindings = Object.entries(report?.modes ?? {}).flatMap(([mode, rows]) => rows
    .filter((row) => row.sequences.length > 0)
    .map((row) => ({ ...row, mode, keys: row.sequences.map((sequence) => sequence.map(formatStep).join(" ")).join(" / ") })))
    .filter((row) => [row.mode, keybindingModeLabel(row.mode), row.action, keybindingLabel(row.action), row.keys]
      .some((text) => text.toLocaleLowerCase().includes(query)));

  return <PageLayout>
    <PageHeader title={tr("nav-keybindings")} description={tr("keybindings-diagnostics-description")} />
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {!settings && !error && <p className="text-sm text-muted-foreground">{tr("msg-loading")}</p>}
    {settings && report && <>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-status")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>{tr("keybindings-preset")}: <Badge variant="secondary">{report.preset === "default" ? tr("gui-default") : report.preset}</Badge></p>
          <p>{tr("keybindings-config")}: {tr(`keybindings-config-${settings.source}`)}</p>
          <div className="flex flex-wrap gap-2">
            <Badge variant={report.issues.length ? "destructive" : "secondary"}>{tr("keybindings-problem-count", { count: report.issues.length })}</Badge>
            <Badge variant={report.conflicts.length ? "destructive" : "secondary"}>{tr("keybindings-conflict-count", { count: report.conflicts.length })}</Badge>
          </div>
          {report.issues.length + report.conflicts.length === 0 && <p role="status">{tr("keybindings-no-problems")}</p>}
        </CardContent>
      </Card>
      {report.issues.length > 0 && <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-issues")}</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead>{tr("keybindings-column-mode")}</TableHead><TableHead>{tr("keybindings-column-function")}</TableHead><TableHead>{tr("keybindings-column-reason")}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{report.issues.map((issue, index) => <TableRow key={index}>
              <TableCell>{keybindingModeLabel(issue.mode)}</TableCell>
              <TableCell>{issue.action === null ? tr("keybindings-no-function") : keybindingLabel(issue.action)}</TableCell>
              <TableCell>{issue.kind === "wrong_section"
                ? tr("keybindings-issue-wrong_section", { sections: issue.works_in.map(keybindingModeLabel).join(", ") })
                : issue.kind === "invalid_key"
                  ? tr("keybindings-issue-invalid_key", { detail: issue.detail! })
                  : tr(`keybindings-issue-${issue.kind}`)}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </CardContent>
      </Card>}
      {report.conflicts.length > 0 && <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-conflicts")}</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              <TableHead>{tr("keybindings-column-mode")}</TableHead><TableHead>{tr("keybindings-column-keys")}</TableHead><TableHead>{tr("keybindings-column-first-function")}</TableHead><TableHead>{tr("keybindings-column-second-function")}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{report.conflicts.map((conflict, index) => <TableRow key={index}>
              <TableCell>{keybindingModeLabel(conflict.mode)}</TableCell><TableCell><kbd>{conflict.key}</kbd></TableCell>
              <TableCell>{keybindingLabel(conflict.first_action)}</TableCell><TableCell>{keybindingLabel(conflict.second_action)}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </CardContent>
      </Card>}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-all-bindings")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Input aria-label={tr("keybindings-search")} placeholder={tr("keybindings-search")} value={search} onChange={(event) => setSearch(event.target.value)} />
          <Table>
            <TableHeader><TableRow>
              <TableHead>{tr("keybindings-column-mode")}</TableHead><TableHead>{tr("keybindings-column-function")}</TableHead><TableHead>{tr("keybindings-column-keys")}</TableHead><TableHead>{tr("keybindings-column-source")}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{bindings.map((binding) => <TableRow key={`${binding.mode}:${binding.action}`}>
              <TableCell>{keybindingModeLabel(binding.mode)}</TableCell><TableCell>{keybindingLabel(binding.action)}</TableCell>
              <TableCell><kbd>{binding.keys}</kbd></TableCell><TableCell>{tr(`keybindings-source-${binding.source}`)}</TableCell>
            </TableRow>)}
              {bindings.length === 0 && <TableRow><TableCell colSpan={4} className="text-muted-foreground">{tr("keybindings-no-bindings")}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-unavailable")}</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>{tr("keybindings-column-function")}</TableHead><TableHead>{tr("keybindings-column-reason")}</TableHead></TableRow></TableHeader>
            <TableBody>{report.unavailable.map((item) => <TableRow key={item.action}>
              <TableCell>{keybindingLabel(item.action)}</TableCell><TableCell>{tr(`keybindings-unavailable-${item.reason}`)}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </CardContent>
      </Card>
    </>}
  </PageLayout>;
}
