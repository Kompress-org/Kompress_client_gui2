import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { TrialBalance, TrialBalanceRow } from "@/lib/accounting";
import { isZeroReportAmount } from "@/lib/financialReports";
import { amountOf, type Money } from "@/lib/money";
import { uiTable } from "@/lib/uiTable";
import { uiText } from "@/lib/uiText";
import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/layout/Placeholder";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildTree, type Node } from "./BalanceSheetSection";

type Totals = NonNullable<TrialBalance["totals"]>;
type Line = { kind: "node"; node: Node<TrialBalanceRow>; depth: number } | { kind: "more"; parent: string; depth: number; remaining: number };
type Props = { rows: TrialBalanceRow[]; totals: Totals; currency: string; query: string };
const fields = ["opening_debit", "opening_credit", "period_debit", "period_credit", "closing_debit", "closing_credit"] as const;
const labels = ["accounting-opening-debit", "accounting-opening-credit", "accounting-period-debit", "accounting-period-credit", "accounting-closing-debit", "accounting-closing-credit"];
const PAGE = 50;
const OPEN_ALL_LIMIT = 40;

export function TrialBalanceSection({ rows, totals, currency, query }: Props) {
  const { t } = useTranslation();
  const tree = useMemo(() => buildTree(rows, (row) => !row.is_summary), [rows]);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [limits, setLimits] = useState<Record<string, number>>({});
  const needle = query.trim().toLocaleLowerCase();
  const defaultOpen = rows.length <= OPEN_ALL_LIMIT;
  const hit = (node: Node<TrialBalanceRow>): boolean => (!!node.row && node.row.account.toLocaleLowerCase().includes(needle)) || node.children.some(hit);
  const lines = useMemo(() => {
    const out: Line[] = [];
    const walk = (nodes: Node<TrialBalanceRow>[], parent: string, depth: number) => {
      const shown = needle ? nodes.filter(hit) : nodes;
      const limit = limits[parent] ?? PAGE;
      shown.slice(0, limit).forEach((node) => {
        out.push({ kind: "node", node, depth });
        if (node.children.length && (needle ? true : toggled[node.path] ?? defaultOpen)) walk(node.children, node.path, depth + 1);
      });
      if (shown.length > limit) out.push({ kind: "more", parent, depth, remaining: shown.length - limit });
    };
    walk(tree, "", 0);
    return out;
  }, [tree, toggled, limits, needle, defaultOpen]);
  const numeric = `${uiTable.numericCell} font-mono`;
  const money = (value: Money | null) => amountOf(value);
  const cell = (value: Money | null) => isZeroReportAmount(value) ? <span className="text-muted-foreground">–</span> : money(value);
  const indent = (depth: number) => ({ paddingLeft: `${depth + 0.75}rem` });
  const parents = (nodes: Node<TrialBalanceRow>[]): string[] => nodes.flatMap((node) => node.children.length ? [node.path, ...parents(node.children)] : []);
  const setAll = (open: boolean) => setToggled(Object.fromEntries(parents(tree).map((path) => [path, open])));

  return <div className="space-y-2">
    <div className="flex items-center justify-between gap-3">
      <p className={uiText.help}>{currency}</p>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>{t("financial-expand-all")}</Button>
        <Button variant="ghost" size="sm" onClick={() => setAll(false)}>{t("financial-collapse-all")}</Button>
      </div>
    </div>
    <div className="rounded-md border [&_[data-slot=table-container]]:max-h-[65vh] [&_[data-slot=table-container]]:overflow-y-auto"><Table>
      <TableHeader className="sticky top-0 z-10 bg-background"><TableRow><TableHead>{t("accounting-account")}</TableHead>{labels.map((label) => <TableHead key={label} className="text-right">{t(label)}</TableHead>)}</TableRow></TableHeader>
      <TableBody>
        {lines.map((line) => {
          if (line.kind === "more") return <TableRow key={`more:${line.parent}`}><TableCell colSpan={7} style={indent(line.depth)}><Button variant="link" className="h-auto p-0" onClick={() => setLimits((current) => ({ ...current, [line.parent]: (current[line.parent] ?? PAGE) + PAGE }))}>{t("financial-show-more", { count: line.remaining })}</Button></TableCell></TableRow>;
          const { node } = line, open = needle ? true : toggled[node.path] ?? defaultOpen;
          return <TableRow key={node.path} className={node.row?.is_summary ? "bg-muted/50 font-medium" : undefined}>
            <TableCell className="whitespace-nowrap" style={indent(line.depth)}>
              {node.children.length
                ? <button type="button" className="flex items-center gap-1" aria-expanded={open} onClick={() => setToggled((current) => ({ ...current, [node.path]: !open }))}>{open ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}{node.path}<span className={`${uiText.help} font-normal`}>· {t("financial-accounts-count", { count: node.accounts })}</span></button>
                : node.path}
            </TableCell>
            {fields.map((field) => <TableCell key={field} className={numeric}>{node.row ? cell(node.row[field]) : ""}</TableCell>)}
          </TableRow>;
        })}
        {!lines.length && <TableRow><TableCell colSpan={7} className="text-center"><Placeholder>{t(needle ? "financial-no-matches" : "financial-no-activity")}</Placeholder></TableCell></TableRow>}
      </TableBody>
      <TableFooter className="sticky bottom-0 z-10 bg-muted"><TableRow><TableCell className="font-semibold">{t("financial-all-accounts")}</TableCell>{fields.map((field) => <TableCell key={field} className={`${numeric} font-semibold`}>{money(totals[field])}</TableCell>)}</TableRow></TableFooter>
    </Table></div>
  </div>;
}
