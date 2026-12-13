import { Plus, Trash2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import {
  CONDITION_OPERATORS,
  operatorTakesOperand,
  type ConditionClause,
  type ConditionCombinator,
  type ConditionGroup,
  type ConditionNode,
  type ConditionOperand,
  type ConditionOperator,
  type InteractionColumn,
} from "./types";

const OPERATOR_LABEL_KEY: Record<ConditionOperator, string> = {
  is_empty: "interactions-op-is-empty",
  is_not_empty: "interactions-op-is-not-empty",
  equals: "interactions-op-equals",
  not_equals: "interactions-op-not-equals",
  less_than: "interactions-op-less-than",
  less_than_or_equal: "interactions-op-less-than-or-equal",
  greater_than: "interactions-op-greater-than",
  greater_than_or_equal: "interactions-op-greater-than-or-equal",
  contains: "interactions-op-contains",
};

export function createDefaultClause(columns: readonly InteractionColumn[]): ConditionNode {
  return {
    kind: "leaf",
    column: columns[0]?.name ?? "",
    operator: "is_empty",
  };
}

type ConditionGroupEditorProps = {
  group: ConditionGroup;
  columns: readonly InteractionColumn[];
  depth?: number;
  onChange: (next: ConditionGroup) => void;
  onRemove?: () => void;
};

export function ConditionGroupEditor({ group, columns, depth = 0, onChange, onRemove }: ConditionGroupEditorProps) {
  const columnNames = columns.map((column) => column.name);

  function updateItem(index: number, nextItem: ConditionNode) {
    onChange({
      ...group,
      items: group.items.map((item, idx) => (idx === index ? nextItem : item)),
    });
  }

  function removeItem(index: number) {
    onChange({
      ...group,
      items: group.items.filter((_, idx) => idx !== index),
    });
  }

  function addClause() {
    onChange({
      ...group,
      items: [...group.items, createDefaultClause(columns)],
    });
  }

  function addGroup() {
    const nested: ConditionNode = {
      kind: "group",
      combinator: group.combinator === "all" ? "any" : "all",
      items: [createDefaultClause(columns)],
    };
    onChange({
      ...group,
      items: [...group.items, nested],
    });
  }

  function updateClause(index: number, clause: ConditionClause, patch: Partial<ConditionClause>) {
    const merged: ConditionClause = { ...clause, ...patch };
    if (!operatorTakesOperand(merged.operator)) {
      delete merged.rhs;
    } else if (!merged.rhs) {
      merged.rhs = { kind: "literal", value: "" };
    }
    updateItem(index, { kind: "leaf", ...merged });
  }

  function switchOperandKind(index: number, clause: ConditionClause, kind: ConditionOperand["kind"]) {
    const rhs: ConditionOperand = kind === "column"
      ? { kind: "column", column: columnNames.find((name) => name !== clause.column) ?? columnNames[0] ?? "" }
      : { kind: "literal", value: "" };
    updateClause(index, clause, { rhs });
  }

  return (
    <div className={depth > 0 ? "space-y-2.5 rounded-md border bg-muted/40 p-3" : "space-y-2.5"}>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={group.combinator}
          onValueChange={(value) => onChange({ ...group, combinator: value as ConditionCombinator })}
        >
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("interactions-combinator-all")}</SelectItem>
            <SelectItem value="any">{tr("interactions-combinator-any")}</SelectItem>
          </SelectContent>
        </Select>
        <Button type="button" size="sm" variant="outline" onClick={addClause}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          {tr("interactions-add-condition")}
        </Button>
        {depth < 3 && (
          <Button type="button" size="sm" variant="outline" onClick={addGroup}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            {tr("interactions-add-group")}
          </Button>
        )}
        {onRemove && (
          <Button type="button" size="sm" variant="ghost" onClick={onRemove} aria-label={tr("common-remove")}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {group.items.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr("interactions-empty-group")}</p>
      ) : (
        <div className="space-y-2">
          {group.items.map((item, index) => {
            if (item.kind === "group") {
              return (
                <ConditionGroupEditor
                  key={index}
                  group={{ combinator: item.combinator, items: item.items }}
                  columns={columns}
                  depth={depth + 1}
                  onChange={(nextGroup) => updateItem(index, { kind: "group", ...nextGroup })}
                  onRemove={() => removeItem(index)}
                />
              );
            }
            const takesOperand = operatorTakesOperand(item.operator);
            const rhs = item.rhs ?? { kind: "literal" as const, value: "" };
            return (
              <div key={index} className="flex flex-wrap items-center gap-2 rounded-md border bg-background p-2">
                <Select
                  value={item.column}
                  onValueChange={(column) => updateClause(index, item, { column })}
                >
                  <SelectTrigger className="w-44">
                    <SelectValue placeholder={tr("validation-column")} />
                  </SelectTrigger>
                  <SelectContent>
                    {columnNames.map((name) => (
                      <SelectItem key={name} value={name}>{name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={item.operator}
                  onValueChange={(operator) => updateClause(index, item, { operator: operator as ConditionOperator })}
                >
                  <SelectTrigger className="w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONDITION_OPERATORS.map((operator) => (
                      <SelectItem key={operator} value={operator}>{tr(OPERATOR_LABEL_KEY[operator])}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {takesOperand && (
                  <>
                    <Select
                      value={rhs.kind}
                      onValueChange={(kind) => switchOperandKind(index, item, kind as ConditionOperand["kind"])}
                    >
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="literal">{tr("interactions-operand-literal")}</SelectItem>
                        <SelectItem value="column">{tr("interactions-operand-column")}</SelectItem>
                      </SelectContent>
                    </Select>

                    {rhs.kind === "column" ? (
                      <Select
                        value={rhs.column}
                        onValueChange={(column) => updateClause(index, item, { rhs: { kind: "column", column } })}
                      >
                        <SelectTrigger className="w-44">
                          <SelectValue placeholder={tr("validation-column")} />
                        </SelectTrigger>
                        <SelectContent>
                          {columnNames.map((name) => (
                            <SelectItem key={name} value={name}>{name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        value={rhs.value}
                        onChange={(event) => updateClause(index, item, { rhs: { kind: "literal", value: event.target.value } })}
                        placeholder={tr("interactions-value-placeholder")}
                        className="w-44"
                      />
                    )}
                  </>
                )}

                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="ml-auto h-8 w-8"
                  onClick={() => removeItem(index)}
                  aria-label={tr("common-remove")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
