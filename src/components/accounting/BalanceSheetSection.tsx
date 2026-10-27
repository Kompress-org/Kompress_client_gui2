import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useTranslation } from "@/i18n";
import type { StatementRow } from "@/lib/financialReports";
import { amountOf, type Money } from "@/lib/money";
import { uiTable } from "@/lib/uiTable";
import { uiText } from "@/lib/uiText";
import { Button } from "@/components/ui/button";
import { Placeholder } from "@/components/layout/Placeholder";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type Node<T> = { path: string; row?: T; children: Node<T>[]; accounts: number };
type Line = { kind: "node"; node: Node<StatementRow>; depth: number } | { kind: "more"; parent: string; depth: number; remaining: number };
type Props = { groupTotal?: (path: string) => string | undefined; onAccount?: (account: string) => void; label: string; rows: StatementRow[]; total: Money | null; currency: string; query: string; extra?: ReactNode };
const PAGE = 50;
const collapse = (node: Node<StatementRow>): Node<StatementRow> => node.children.length === 1 && !node.row ? collapse(node.children[0]) : node;
// Small statements start fully open; large ones start closed so the page stays light.
const OPEN_ALL_LIMIT = 40;

export function buildTree<T extends { account: string }>(rows: T[], counted: (row: T) => boolean = () => true): Node<T>[] {
  const roots: Node<T>[] = [], index = new Map<string, Node<T>>();
  for (const row of rows) {
    const parts = row.account.split("/");
    let siblings = roots;
    parts.forEach((_, position) => {
      const path = parts.slice(0, position + 1).join("/");
      let node = index.get(path);
      if (!node) { node = { path, children: [], accounts: 0 }; index.set(path, node); siblings.push(node); }
      if (counted(row)) node.accounts++;
      if (position === parts.length - 1) node.row = row;
      siblings = node.children;
    });
  }
  return roots;
}

export function BalanceSheetSection({ label, rows, total, currency, query, extra, onAccount, groupTotal }: Props) {
  const { t } = useTranslation();
  const tree = useMemo(() => buildTree(rows), [rows]);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [limits, setLimits] = useState<Record<string, number>>({});
  const needle = query.trim().toLocaleLowerCase();
  const defaultOpen = rows.length <= OPEN_ALL_LIMIT;
  const hit = (node: Node<StatementRow>): boolean => (!!node.row && node.row.account.toLocaleLowerCase().includes(needle)) || node.children.some(hit);
  const lines = useMemo(() => {
    const out: Line[] = [];
    const walk = (nodes: Node<StatementRow>[], parent: string, depth: number) => {
      const shown = needle ? nodes.filter(hit) : nodes;
      const limit = limits[parent] ?? PAGE;
      shown.slice(0, limit).map(collapse).forEach((node) => {
        out.push({ kind: "node", node, depth });
        if (node.children.length && (needle ? true : toggled[node.path] ?? defaultOpen)) walk(node.children, node.path, depth + 1);
      });
      if (shown.length > limit) out.push({ kind: "more", parent, depth, remaining: shown.length - limit });
    };
    walk(tree, "", 0);
    return out;
  }, [tree, toggled, limits, needle, defaultOpen]);
  const numeric = `${uiTable.numericCell} font-mono`;
  const money = (value: Money | null) => `${amountOf(value)} ${currency}`;
  const indent = (depth: number) => ({ paddingLeft: `${depth + 0.75}rem` });
  const parents = (nodes: Node<StatementRow>[]): string[] => nodes.map(collapse).flatMap((node) => node.children.length ? [node.path, ...parents(node.children)] : []);
  const setAll = (open: boolean) => setToggled(Object.fromEntries(parents(tree).map((path) => [path, open])));

  return <div className="space-y-2">
    <div className="flex justify-end gap-2">
      <Button variant="ghost" size="sm" onClick={() => setAll(true)}>{t("financial-expand-all")}</Button>
      <Button variant="ghost" size="sm" onClick={() => setAll(false)}>{t("financial-collapse-all")}</Button>
    </div>
    <div className="rounded-md border [&_[data-slot=table-container]]:max-h-[60vh] [&_[data-slot=table-container]]:overflow-y-auto"><Table>
      <TableHeader className="sticky top-0 z-10 bg-background"><TableRow><TableHead>{t(label)}</TableHead><TableHead className="text-right">{t("financial-amount")}</TableHead></TableRow></TableHeader>
      <TableBody>
        {lines.map((line) => {
          if (line.kind === "more") return <TableRow key={`more:${line.parent}`}><TableCell colSpan={2} style={indent(line.depth)}><Button variant="link" className="h-auto p-0" onClick={() => setLimits((current) => ({ ...current, [line.parent]: (current[line.parent] ?? PAGE) + PAGE }))}>{t("financial-show-more", { count: line.remaining })}</Button></TableCell></TableRow>;
          const { node } = line, open = needle ? true : toggled[node.path] ?? defaultOpen;
          return <TableRow key={node.path} className={node.children.length ? "bg-muted/50" : undefined}>
            <TableCell style={indent(line.depth)}>
              {node.children.length
                ? <button type="button" className="flex items-center gap-1 font-medium" aria-expanded={open} onClick={() => setToggled((current) => ({ ...current, [node.path]: !open }))}>{open ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}{node.path}<span className={`${uiText.help} font-normal`}>· {t("financial-accounts-count", { count: node.accounts })}</span></button>
                : node.row && onAccount ? <Button variant="link" className="h-auto p-0" onClick={() => onAccount(node.path)}>{node.path}</Button> : node.path}
            </TableCell>
            <TableCell className={numeric}>{node.row ? money(node.row.amount) : groupTotal?.(node.path) ?? ""}</TableCell>
          </TableRow>;
        })}
        {extra}
        {!lines.length && !extra && <TableRow><TableCell colSpan={2} className="text-center"><Placeholder>{t(needle ? "financial-no-matches" : "financial-no-activity")}</Placeholder></TableCell></TableRow>}
      </TableBody>
    </Table>
    <div className="flex justify-between gap-3 border-t bg-muted px-3 py-2 text-sm font-semibold"><span>{t(label)}</span><span className={numeric}>{money(total)}</span></div></div>
  </div>;
}
