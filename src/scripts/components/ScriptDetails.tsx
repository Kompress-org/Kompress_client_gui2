import { Badge } from "@/shared/ui/badge";
import { translate as tr } from "@/i18n";
import { aggregateOperationLabel, ledgerEffectOperationLabel } from "@/shared/utils/protocolEnums";
import type { FormScriptDependency, FormTableScript } from "@/records/lib/scripts";
import { uiText } from "@/shared/utils/uiText";

function dependencyLabel(dependency: FormScriptDependency): string {
  if (dependency.kind.kind === "columnAccess") return tr("ui-value1-column", { value1: dependency.targetTable ? `${dependency.targetTable}.` : "", column: dependency.kind.column });
  if (dependency.kind.kind === "relatedAggregate") return tr("ui-operation-value2-via-viatable", { operation: aggregateOperationLabel(dependency.kind.operation), value2: dependency.kind.column ? ` ${dependency.kind.column}` : "", viaTable: dependency.kind.viaTable });
  return tr("ui-operation-column", { operation: ledgerEffectOperationLabel(dependency.kind.operation), column: dependency.kind.column });
}

export function ScriptDetails({ item }: { item: FormTableScript }) {
  return <>
    {item.dependencies.length > 0 ? (
      <div className="flex flex-wrap gap-1" aria-label={tr("logic-dependencies-for", { column: item.targetColumn })}>
        {item.dependencies.map((dependency, index) => (
          <Badge key={`${dependencyLabel(dependency)}-${index}`} variant="secondary" className="font-normal">
            {dependencyLabel(dependency)}
          </Badge>
        ))}
      </div>
    ) : (
      <p className={uiText.hint}>{tr("gui-no-stored-dependencies")}</p>
    )}
    <div className="max-w-full overflow-x-auto rounded border bg-muted">
      <pre className="min-w-max p-2 font-mono text-xs whitespace-pre">{item.script}</pre>
    </div>
  </>;
}
