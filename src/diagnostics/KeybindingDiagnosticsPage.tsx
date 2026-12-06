import { useEffect, useState } from "react";
import { diagnosticsApi } from "@/diagnostics/api";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import type { CommandIssue, SettingsResponse } from "@/diagnostics/settings/config";
import { commandLineLabel } from "@/shared/keybindings/commandLine";
import { configIssueLine, configIssueText, isKeyIssue } from "@/diagnostics/settings/configIssues";
import { keybindingLabel, keybindingModeLabel } from "@/shared/keybindings/keybindingLabels";
import { formatStep } from "@/shared/keybindings/keybindings";
import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Hint } from "@/shared/ui/hint";
import { Badge } from "@/shared/ui/badge";
import { Input } from "@/shared/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

/** Phones wrap cells instead of scrolling every column sideways. */
const compactTable = "max-sm:[&_td]:whitespace-normal max-sm:[&_td]:break-words max-sm:[&_th]:whitespace-normal";

function commandIssueText(issue: CommandIssue): string {
  return issue.rename_to ? tr("keybindings-command-issue-rename", { name: issue.rename_to }) : tr(`keybindings-command-issue-${issue.kind}`);
}

export default function KeybindingDiagnosticsPage() {
  useTranslation();
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    diagnosticsApi.getSettings().then((value) => {
      if (!cancelled) setSettings(value);
    }).catch((cause) => {
      if (!cancelled) setError(translateError(cause));
    });
    return () => { cancelled = true; };
  }, []);

  const report = settings?.keybindings;
  const commands = settings?.commands;
  const settingIssues = settings?.issues.filter(isKeyIssue) ?? [];
  const problemCount = (report?.issues.length ?? 0) + (commands?.issues.length ?? 0) + settingIssues.length;
  const query = search.trim().toLocaleLowerCase();
  const bindings = Object.entries(report?.modes ?? {}).flatMap(([mode, rows]) => rows
    .filter((row) => row.sequences.length > 0)
    .map((row) => ({ ...row, mode, keys: row.sequences.map((sequence) => sequence.map(formatStep).join(" ")).join(" / ") })))
    .filter((row) => [row.mode, keybindingModeLabel(row.mode), row.action, keybindingLabel(row.action), row.keys]
      .some((text) => text.toLocaleLowerCase().includes(query)));

  return <PageLayout>
    <PageHeader title={tr("nav-keybindings")} hint="keybindings-diagnostics-description" />
    {error && <ErrorAlert>{error}</ErrorAlert>}
    {!settings && !error && <p className="text-sm text-muted-foreground">{tr("msg-loading")}</p>}
    {settings && report && commands && <>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-status")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>{tr("keybindings-preset")}: <Badge variant="secondary">{report.preset === "default" ? tr("gui-default") : report.preset}</Badge></p>
          <p>{tr("keybindings-config")}: {tr(`keybindings-config-${settings.source}`)}{settings.source === "config" && <> · <code className="break-all">{settings.config_path}</code></>}</p>
          <div className="flex flex-wrap gap-2">
            <Badge variant={problemCount ? "destructive" : "secondary"}>{tr("keybindings-problem-count", { count: problemCount })}</Badge>
            <Badge variant={report.conflicts.length ? "destructive" : "secondary"}>{tr("keybindings-conflict-count", { count: report.conflicts.length })}</Badge>
          </div>
          {problemCount + report.conflicts.length === 0 && <p role="status">{tr("keybindings-no-problems")}</p>}
        </CardContent>
      </Card>
      {problemCount > 0 && <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-issues")}</CardTitle></CardHeader>
        <CardContent className="max-sm:px-4">
          <Table className={compactTable}>
            <TableHeader><TableRow>
              <TableHead>{tr("keybindings-column-mode")}</TableHead><TableHead>{tr("keybindings-column-function")}</TableHead><TableHead>{tr("keybindings-column-reason")}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{settingIssues.map((issue, index) => <TableRow key={`setting-${index}`}>
              <TableCell>config.toml</TableCell>
              <TableCell><code className="break-all">{configIssueLine(issue)}</code></TableCell>
              <TableCell>{configIssueText(issue)}</TableCell>
            </TableRow>)}
              {report.issues.map((issue, index) => <TableRow key={index}>
              <TableCell>{keybindingModeLabel(issue.mode)}</TableCell>
              <TableCell>{issue.action === null ? tr("keybindings-no-function") : keybindingLabel(issue.action)}</TableCell>
              <TableCell>{issue.kind === "wrong_section"
                ? tr("keybindings-issue-wrong_section", { sections: issue.works_in.map(keybindingModeLabel).join(", ") })
                : issue.kind === "invalid_key"
                  ? tr("keybindings-issue-invalid_key", { detail: issue.detail! })
                  : tr(`keybindings-issue-${issue.kind}`)}</TableCell>
            </TableRow>)}
              {commands.issues.map((issue, index) => <TableRow key={`command-${index}`}>
                <TableCell>{tr("keybindings-commands")}</TableCell>
                <TableCell><code>{issue.key === null ? `commands = ${issue.value}` : `${issue.key} = ${issue.value}`}</code></TableCell>
                <TableCell>{commandIssueText(issue)}</TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </CardContent>
      </Card>}
      {report.conflicts.length > 0 && <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-conflicts")}</CardTitle></CardHeader>
        <CardContent className="max-sm:px-4">
          <Table className={compactTable}>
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
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-base">{tr("keybindings-commands")}<Hint id="keybindings-commands-help" /></CardTitle></CardHeader>
        <CardContent className="space-y-3 max-sm:px-4">
          <Table className={compactTable}>
            <TableHeader><TableRow>
              <TableHead>{tr("keybindings-column-function")}</TableHead><TableHead>{tr("keybindings-column-name")}</TableHead><TableHead>{tr("keybindings-column-aliases")}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{commands.commands.map((command) => <TableRow key={command.name}>
              <TableCell>{commandLineLabel(command.action)}</TableCell>
              <TableCell><kbd>:{command.name}</kbd></TableCell>
              <TableCell className="space-x-2">{command.aliases.map((alias) => <kbd key={alias}>:{alias}</kbd>)}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{tr("keybindings-all-bindings")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 max-sm:px-4">
          <Input enterKeyHint="search" className="max-sm:min-h-11" aria-label={tr("keybindings-search")} placeholder={tr("keybindings-search")} value={search} onChange={(event) => setSearch(event.target.value)} />
          <Table className={compactTable}>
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
        <CardContent className="max-sm:px-4">
          <Table className={compactTable}>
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
