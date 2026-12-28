import { PageLayout } from "@/shared/layout/PageLayout";
import { moneyRoundingLabel, parseMoneyRounding } from "@/shared/utils/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { reportingApi } from "@/reporting/api";
import { cellText } from "@/reporting/lib/contracts";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Textarea } from "@/shared/ui/textarea";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { Badge } from "@/shared/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Separator } from "@/shared/ui/separator";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Copy, Check, ChevronDown, Database, Search, Sparkles } from "lucide-react";
import { uiText } from "@/shared/utils/uiText";
import { Hint } from "@/shared/ui/hint";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { hasCustomSql, initialSql } from "./lib/draftChanges";

// ── mirrors web/src/pages/analytics/loader.rs helpers ───────────────────────
function quoteIdentifier(identifier: string): string {
  return tr("ui-value1", { value1: identifier.replace(/"/g, '""') });
}

type CatalogColumnView = { name: string; insertText: string; details: string };
type CatalogLinkView = { sourceColumn: string; linkedTable: string; required: boolean };
type CatalogTableView = { name: string; starterQuery: string; columns: CatalogColumnView[]; links: CatalogLinkView[]; excludedMoneyColumns: string[] };

function catalogViewFromResponse(res: any): { tables: CatalogTableView[]; llmContext: string; profileName: string } {
  const profileName: string = res.profile_name ?? res.profileName ?? "";
  const rawTables: any[] = res.tables ?? [];
  const tables: CatalogTableView[] = rawTables.map((table: any) => {
    const name: string = table.name ?? "";
    const starterQuery = `SELECT *\nFROM ${quoteIdentifier(name)}\nLIMIT 100;`;
    const columns: CatalogColumnView[] = (table.columns ?? []).map((col: any) => {
      let details: string = col.field_type ?? col.fieldType ?? col.data_type ?? "text";
      if (col.is_system ?? col.isSystem) details += `, ${tr("column-flag-system")}`;
      const rounding = parseMoneyRounding(col.rounding);
      if (!(col.is_system ?? col.isSystem)) details += `, ${tr("analytics-column-rounding", { rounding: moneyRoundingLabel(rounding) })}`;
      const currency: string = col.currency ?? "";
      if (currency) details += `, ${tr("analytics-column-currency", { currency: currency })}`;
      return { name: col.name ?? "", insertText: quoteIdentifier(col.name ?? ""), details };
    });
    const links: CatalogLinkView[] = (table.links ?? []).map((link: any) => ({
      sourceColumn: link.source_column ?? link.sourceColumn ?? "",
      linkedTable: link.linked_table ?? link.linkedTable ?? "",
      required: !!(link.required),
    }));
    return { name, starterQuery, columns, links, excludedMoneyColumns: table.excluded_money_columns ?? [] };
  });
  let llmContext = [
    tr("analytics-llm-prompt-intro"),
    tr("analytics-llm-prompt-profile", { profile: profileName }),
    "",
    tr("analytics-llm-prompt-rules"),
    tr("analytics-llm-prompt-only-sql"),
    tr("analytics-llm-prompt-one-select"),
    tr("analytics-llm-prompt-public-aliases"),
    tr("analytics-llm-prompt-no-physical-columns"),
    tr("analytics-llm-prompt-limit"),
    tr("analytics-llm-prompt-chart-order"),
    "",
    tr("analytics-llm-prompt-schema"),
  ].join("\n") + "\n";
  for (const table of rawTables) {
    llmContext += `\n${tr("analytics-llm-prompt-table", { table: quoteIdentifier(table.name ?? "") })}\n  ${tr("analytics-llm-prompt-columns")}\n`;
    for (const col of table.columns ?? []) {
      llmContext += `  - ${quoteIdentifier(col.name ?? "")}: ${col.field_type ?? col.fieldType ?? "text"}`;
      if (col.is_system ?? col.isSystem) llmContext += ` [${tr("analytics-llm-prompt-system")}]`;
      const rounding = parseMoneyRounding(col.rounding);
      if (!(col.is_system ?? col.isSystem)) llmContext += ` [${tr("analytics-llm-prompt-rounding", { rounding: moneyRoundingLabel(rounding) })}]`;
      const currency: string = col.currency ?? "";
      if (currency) llmContext += ` [${tr("analytics-llm-prompt-currency", { currency: currency })}]`;
      llmContext += "\n";
    }
    if ((table.links ?? []).length > 0) {
      llmContext += `  ${tr("analytics-llm-prompt-links")}\n`;
      for (const link of table.links ?? []) {
        llmContext += `  - ${tr("analytics-llm-prompt-reference", { source: quoteIdentifier(link.source_column ?? link.sourceColumn ?? ""), target: quoteIdentifier(link.linked_table ?? link.linkedTable ?? ""), requirement: tr(link.required ? "analytics-required" : "gui-optional") })}\n`;
      }
    }
  }
  return { tables, llmContext, profileName };
}

// ── mirrors web/src/pages/analytics/ui.rs::chart_option ────────────────────
function buildChartOption(columns: string[], rows: string[][], chartType: string): { option: any; error?: string } {
  if (chartType === "table") return { option: null };
  if (columns.length < 2) return { option: null, error: tr("msg-a-chart-needs-at-least-two-columns-category-and-value") };
  const names = columns;
  try {
    if (chartType === "pie") {
      return {
        option: {
          tooltip: { trigger: "item" },
          legend: { type: "scroll", bottom: 0 },
          series: [{ type: "pie", radius: ["25%", "68%"], data: rows.map((row) => ({ name: row[0] ?? "", value: row[1] ?? "" })) }],
        },
      };
    }
    if (chartType === "scatter") {
      return {
        option: {
          tooltip: { trigger: "item" },
          xAxis: { name: names[0], type: "value" },
          yAxis: { name: names[1], type: "value" },
          series: [{ name: names[1], type: "scatter", data: rows.map((row) => [row[0] ?? "", row[1] ?? ""]) }],
        },
      };
    }
    if (chartType === "bar" || chartType === "line") {
      const series = names.slice(1).map((name, idx) => ({
        name,
        type: chartType,
        smooth: chartType === "line",
        data: rows.map((row) => row[idx + 1] ?? ""),
      }));
      return {
        option: {
          tooltip: { trigger: "axis" },
          legend: { type: "scroll", bottom: 0 },
          grid: { left: 55, right: 25, top: 35, bottom: 70, containLabel: true },
          xAxis: { type: "category", data: rows.map((row) => row[0] ?? "") },
          yAxis: { type: "value" },
          series,
        },
      };
    }
    return { option: null, error: tr("ui-unknown-chart-type-charttype", { chartType: chartType }) };
  } catch (e: any) {
    return { option: null, error: translateError(e) };
  }
}

export default function AnalyticsPage({ profile }: { profile: string }) {
  const [catalog, setCatalog] = useState<CatalogTableView[]>([]);
  const [llmContext, setLlmContext] = useState("");
  const [sql, setSql] = useState(initialSql);
  const dirty = hasCustomSql(sql, catalog);
  const replaceSql = useDraftAction([profile, sql, catalog]);
  const [maxRows, setMaxRows] = useState("1000");
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [chartError, setChartError] = useState("");
  const [busy, setBusy] = useState(false);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [chartType, setChartType] = useState("table");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const sqlRef = useRef<HTMLTextAreaElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<any>(null);

  useEffect(() => {
    if (profile) loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  async function loadCatalog() {
    if (!profile) { setError(tr("msg-choose-a-profile")); return; }
    setCatalogBusy(true);
    setError("");
    try {
      const res = await reportingApi.getAnalyticsCatalog(profile);
      const view = catalogViewFromResponse(res);
      setCatalog(view.tables);
      setLlmContext(view.llmContext);
      setError("");
    } catch (e: any) { setError(translateError(e)); } finally { setCatalogBusy(false); }
  }

  async function run() {
    if (!profile) { setError(tr("msg-choose-a-profile")); return; }
    setBusy(true);
    setError("");
    setChartError("");
    try {
      const res = await reportingApi.executeQuery(profile, sql, Number(maxRows));
      const cols = res.columns.map((column) => column.name);
      setColumns(cols);
      setRows(res.rows.map((row) => row.map(cellText)));
      const truncated = !!res.truncated;
      const count = res.row_count;
      const elapsed = res.elapsed_ms;
      setStatus(tr(truncated ? "analytics-result-meta-truncated" : "analytics-result-meta", { rows: count, elapsed: elapsed }));
      if (chartType !== "table" && cols.length < 2) {
        setChartError(tr("msg-a-chart-needs-at-least-two-columns-category-and-value"));
      }
    } catch (e: any) { setError(translateError(e)); } finally { setBusy(false); }
  }

  const chartOption = useMemo(() => {
    if (chartType === "table" || rows.length === 0 || columns.length === 0) return null;
    const { option, error } = buildChartOption(columns, rows, chartType);
    if (error) setChartError(error);
    return option;
  }, [columns, rows, chartType]);

  // Render ECharts when option changes — loads ECharts from CDN if not bundled
  useEffect(() => {
    if (!chartOption || chartType === "table" || !chartRef.current) return;
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let instance: any = null;
    const container = chartRef.current;
    const handleWindowResize = () => instance?.resize();
    async function render() {
      try {
        let echarts: any = null;
        try {
          echarts = await import("echarts");
        } catch {
          // fallback: try CDN UMD
          if (!(window as any).echarts) {
            await new Promise<void>((resolve, reject) => {
              const script = document.createElement("script");
              script.src = "https://cdn.jsdelivr.net/npm/echarts@5/dist/echarts.min.js";
              script.onload = () => resolve();
              script.onerror = () => reject(new Error(tr("msg-failed-to-load-echarts")));
              document.head.appendChild(script);
            });
          }
          echarts = (window as any).echarts;
        }
        if (cancelled || !echarts) return;
        instance = echarts.init ? echarts.init(container) : echarts.default?.init?.(container);
        if (!instance) return;
        if (chartInstanceRef.current) {
          try { chartInstanceRef.current.dispose(); } catch {}
        }
        chartInstanceRef.current = instance;
        instance.setOption(chartOption);
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(() => instance?.resize());
          resizeObserver.observe(container);
        } else {
          window.addEventListener("resize", handleWindowResize);
        }
      } catch (e: any) {
        setChartError(translateError(e));
      }
    }
    render();
    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      window.removeEventListener("resize", handleWindowResize);
      if (instance) {
        try { instance.dispose(); } catch {}
        if (chartInstanceRef.current === instance) chartInstanceRef.current = null;
      }
    };
  }, [chartOption, chartType]);

  function insertAtCursor(text: string) {
    const el = sqlRef.current;
    if (!el) { setSql((prev) => prev + text); return; }
    const start = el.selectionStart ?? sql.length;
    const end = el.selectionEnd ?? sql.length;
    const next = sql.slice(0, start) + text + sql.slice(end);
    setSql(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + text.length;
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <PageLayout data-analytics-editor="" data-dirty={dirty || undefined}>
      {error && (
        <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error}</ErrorAlert>
      )}

      <div className="flex flex-wrap gap-2 sm:flex-wrap">
        <Button variant="outline" onClick={loadCatalog} disabled={catalogBusy}>
          {catalogBusy ? tr("msg-loading") : tr("msg-load-catalog")}
        </Button>
        <span className="text-xs text-muted-foreground self-center">
          {catalog.length ? tr("dynamic-length-table-s", { length: catalog.length }) : ""}
        </span>
      </div>

      {catalog.length > 0 && (
        <Card>
          <CardHeader className="min-w-0 pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Database className="h-4 w-4" />
              {tr("gui-catalog")}
            </CardTitle>
            <CardDescription className="break-words">
              {catalog.length}
              {" "}
              {tr("msg-table-s-available-click-a-column-to-insert-its-quoted-i")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {catalog.map((table) => {
              const isOpen = !!expanded[table.name];
              return (
                <Collapsible
                  key={table.name}
                  className="rounded-lg border bg-card"
                  open={isOpen}
                  onOpenChange={(open) => setExpanded((prev) => ({ ...prev, [table.name]: open }))}
                >
                  <div className="flex flex-wrap items-center px-1 py-1">
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-w-0 flex-1 flex-wrap justify-start whitespace-normal px-2 py-1 text-left"
                      >
                        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "" : "-rotate-90"}`} />
                        <code className="min-w-0 break-all text-sm font-semibold">{table.name}</code>
                        <span className="min-w-0 break-words text-xs text-muted-foreground">
                          {table.columns.length}
                          {" "}
                          {tr("msg-columns")}
                          {table.links.length ? tr("dynamic-length-link-s", { length: table.links.length }) : ""}
                        </span>
                      </Button>
                    </CollapsibleTrigger>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-auto min-h-6 whitespace-normal text-xs"
                      onClick={() => void replaceSql(dirty ? {
                        title: tr("analytics-replace-title"),
                        description: tr("analytics-replace-detail", { table: table.name }),
                        confirmLabel: tr("analytics-use-starter"),
                        destructive: true,
                      } : null, () => {
                        setSql(table.starterQuery);
                        sqlRef.current?.focus();
                      })}
                    >
                      {tr("analytics-use-starter")}
                    </Button>
                  </div>
                  <CollapsibleContent className="border-t px-3 py-2 space-y-2">
                    <div className="flex flex-wrap gap-1">
                      {table.columns.map((col) => (
                        <Button
                          variant="outline"
                          size="xs"
                          key={col.name}
                          type="button"
                          onClick={() => insertAtCursor(col.insertText)}
                          className="h-auto max-w-full whitespace-normal break-words bg-muted px-2 py-1 text-left font-mono"
                          title={tr("analytics-column-insert-title", { details: col.details, value: col.insertText })}
                        >
                          <span className="min-w-0 break-all font-semibold">{col.name}</span>
                          <span className="min-w-0 break-words text-muted-foreground sm:ml-2">
                            {col.details}
                          </span>
                        </Button>
                      ))}
                    </div>
                    {table.excludedMoneyColumns.length > 0 && (
                      <div className="break-words text-xs">
                        <span className="font-medium">{tr("analytics-excluded-money-columns")}</span>
                        {" "}
                        {table.excludedMoneyColumns.map((column) => (
                          <code key={column} className="mr-3 break-all">{column}</code>
                        ))}
                      </div>
                    )}
                    {table.links.length > 0 && (
                      <div className="break-words text-xs">
                        <span className="font-medium">{tr("gui-links")}</span>
                        {table.links.map((link, idx) => (
                          <span key={idx} className="mr-3">
                            <code className="break-all">{link.sourceColumn}</code>
                            {" → "}
                            <code className="break-all">{link.linkedTable}</code>
                            {" "}
                            {link.required ? (
                              <Badge variant="secondary" className="ml-1 text-xs">
                                {tr("column-flag-required")}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="ml-1 text-xs">
                                {tr("gui-optional")}
                              </Badge>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
            {llmContext && (
              <Collapsible className="rounded-lg border bg-muted">
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-full flex-wrap justify-start whitespace-normal rounded-b-none px-3 py-2 text-left text-sm font-medium"
                  >
                    <Sparkles className="shrink-0" />
                    {" "}
                    {tr("msg-llm-context")}
                    <Hint id="gui-same-text-as-the-web-catalog-s-llm-context-block-profil" />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="border-t p-3 space-y-2">
                  <Textarea
                    value={llmContext}
                    readOnly
                    className="h-48 min-h-0 max-w-full resize-y overflow-auto whitespace-pre font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await navigator.clipboard.writeText(llmContext);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                  >
                    {copied ? (
                      <>
                        <Check />
                        {tr("analytics-copied")}
                      </>
                    ) : (
                      <>
                        <Copy />
                        {tr("analytics-copy-context")}
                      </>
                    )}
                  </Button>
                </CollapsibleContent>
              </Collapsible>
            )}
          </CardContent>
        </Card>
      )}
      {catalog.length === 0 && !catalogBusy && profile && (
        <Card className="border-dashed">
          <CardContent className="py-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
            <Search className="h-6 w-6" />
            {tr("gui-no-tables-in-this-profile-s-analytics-catalog-load-the-")}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">{tr("gui-query")}<Hint id="gui-single-read-only-select-add-a-limit-unless-the-result-i" /></CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            ref={sqlRef}
            value={sql}
            onChange={(e) => setSql(e.target.value)}
            placeholder={tr("gui-select")}
            className="h-40 min-h-0 max-w-full resize-y overflow-auto whitespace-pre font-mono text-xs"
          />
          <div className="flex flex-wrap gap-2 sm:flex-wrap">
            <div className="space-y-1">
              <Label>{tr("analytics-max-rows")}</Label>
              <Input value={maxRows} onChange={(e) => setMaxRows(e.target.value)} className="w-32" />
            </div>
            <div className="space-y-1">
              <Label>{tr("analytics-chart")}</Label>
              <Select
                value={chartType}
                onValueChange={(v) => {
                  setChartType(v);
                  setChartError("");
                }}
              >
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="table">{tr("td-col-table")}</SelectItem>
                  <SelectItem value="bar">{tr("analytics-chart-bar")}</SelectItem>
                  <SelectItem value="line">{tr("analytics-chart-line")}</SelectItem>
                  <SelectItem value="pie">{tr("analytics-chart-pie")}</SelectItem>
                  <SelectItem value="scatter">{tr("analytics-chart-scatter")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button className="self-end" onClick={run} disabled={busy}>
              {busy ? tr("msg-running") : tr("msg-run-query")}
            </Button>
            {status && (
              <Badge variant="secondary" className="self-end">{status}</Badge>
            )}
          </div>
          {chartError && (<ErrorAlert>{chartError}</ErrorAlert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{tr("gui-results")}</CardTitle>
          <CardDescription>
            {rows.length}
            {" "}
            {tr("msg-row-s")}
            {columns.length}
            {" "}
            {tr("msg-column-s")}
            {chartType !== "table" && chartOption ? tr("dynamic-charttype-chart", { chartType: chartType }) : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {chartType !== "table" && chartOption && (
            <>
              <div
                ref={chartRef}
                className="h-[clamp(16rem,45vh,24rem)] w-full min-w-0 rounded-lg border bg-card"
              />
              <Separator />
              <Collapsible className="text-xs">
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="link" size="xs" className="h-auto p-0 text-muted-foreground">
                    {tr("gui-chart-option-json-echarts")}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <pre className="mt-2 max-h-[200px] overflow-auto rounded bg-muted p-3 font-mono text-xs">
                    {JSON.stringify(chartOption, null, 2)}
                  </pre>
                </CollapsibleContent>
              </Collapsible>
              <Separator />
            </>
          )}
          <div className="max-h-[min(32rem,60vh)] max-w-full overflow-x-hidden overflow-y-auto overscroll-contain rounded-md border">
            <Table className="min-w-max">
              <TableHeader>
                <TableRow>
                  {columns.map((c) => (
                    <TableHead key={c} className="font-mono text-xs whitespace-nowrap">{c}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, 500).map((r, i) => (
                  <TableRow key={i}>
                    {r.map((cell, j) => (
                      <TableCell key={j} className="font-mono text-xs max-w-[260px] truncate">
                        {cell}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={columns.length || 1}
                      className="text-center text-muted-foreground py-8"
                    >
                      {tr("gui-no-rows-run-a-query")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {rows.length > 500 && (
            <p className={uiText.hint}>
              {tr("msg-showing-first-500-of")}
              {rows.length}
              {" "}
              {tr("msg-rows")}
            </p>
          )}
        </CardContent>
      </Card>
    </PageLayout>
  );
}
