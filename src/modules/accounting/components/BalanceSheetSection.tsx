import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useTranslation } from "@/i18n";
import { amountOf, type Money } from "@/shared/utils/money";
import { uiTable } from "@/shared/utils/uiTable";
import { uiText } from "@/shared/utils/uiText";
import { Button } from "@/shared/ui/button";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Placeholder } from "@/shared/layout/Placeholder";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export type AmountRow = { account: string; amount: Money };
export type Node<T> = { path: string; number: string; label: string; row?: T; total?: T; display_amount?: Money; contra?: boolean; children: Node<T>[]; accounts: number };
type Line = { kind: "node"; node: Node<AmountRow>; depth: number } | { kind: "more"; parent: string; depth: number; remaining: number };
type Props = { natural?: "debit" | "credit"; onAccount?: (account: string) => void; label: string; rows: AmountRow[]; total: Money | null; currency: string; query: string; extra?: ReactNode };
const PAGE = 50;
// Small statements start fully open; large ones start closed so the page stays light.
const OPEN_ALL_LIMIT = 40;

export function useAccountTree<T extends { account: string }>(rows: T[]) {
  const [tree, setTree] = useState<Node<T>[]>([]);
  const [error, setError] = useState("");
  const key = JSON.stringify(rows);
  useEffect(() => {
    let active = true;
    setTree([]);
    setError("");
    invoke<Node<T>[]>("account_report_tree", { rows: JSON.parse(key) }).then((next) => { if (active) setTree(next); }).catch((error) => { if (active) setError(String(error)); });
    return () => { active = false; };
  }, [key]);
  return { tree, error };
}

export function BalanceSheetSection({ label, rows, total, currency, query, extra, onAccount, natural }: Props) {
  const { t } = useTranslation();
  const { tree, error } = useAccountTree(rows);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [limits, setLimits] = useState<Record<string, number>>({});
  const needle = query.trim().toLocaleLowerCase();
  const defaultOpen = rows.length <= OPEN_ALL_LIMIT;
  const hit = (node: Node<AmountRow>): boolean => (!!node.row && node.row.account.toLocaleLowerCase().includes(needle)) || node.children.some(hit);
  const lines = useMemo(() => {
    const out: Line[] = [];
    const walk = (nodes: Node<AmountRow>[], parent: string, depth: number) => {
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
  const money = (value: Money | null) => `${amountOf(value)} ${currency}`;
  const indent = (depth: number) => ({ paddingLeft: `${depth + 0.75}rem` });
  const parents = (nodes: Node<AmountRow>[]): string[] => nodes.flatMap((node) => node.children.length ? [node.path, ...parents(node.children)] : []);
  const setAll = (open: boolean) => setToggled(Object.fromEntries(parents(tree).map((path) => [path, open])));

  return <div className="space-y-2">
    {error && <ErrorAlert>{error}</ErrorAlert>}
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
          return <TableRow key={node.path} className={node.children.length ? "bg-muted" : undefined}>
            <TableCell style={indent(line.depth)}>
              {node.children.length
                ? <button type="button" className="flex items-center gap-1 font-medium" aria-expanded={open} onClick={() => setToggled((current) => ({ ...current, [node.path]: !open }))}>{open ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}{node.label}<span className={`${uiText.help} font-normal`}>· {t("financial-accounts-count", { count: node.accounts })}</span></button>
                : node.row && onAccount ? <Button variant="link" className="h-auto p-0" onClick={() => onAccount(node.number)}>{node.label}</Button> : node.label}
            </TableCell>
            <TableCell className={numeric}>{money((natural ? node.display_amount : undefined) ?? (node.row ?? node.total)?.amount ?? null)}{node.contra && natural && ` (${t(natural === "debit" ? "financial-credit" : "financial-debit")})`}</TableCell>
          </TableRow>;
        })}
        {extra}
        {!error && !lines.length && !extra && <TableRow><TableCell colSpan={2} className="text-center"><Placeholder>{t(needle ? "financial-no-matches" : "financial-no-activity")}</Placeholder></TableCell></TableRow>}
      </TableBody>
    </Table>
    <div className="flex justify-between gap-3 border-t bg-muted px-3 py-2 text-sm font-semibold"><span>{t(label)}</span><span className={numeric}>{money(total)}</span></div></div>
  </div>;
}
