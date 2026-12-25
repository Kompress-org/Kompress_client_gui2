import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";

export type UniqueGroup = { columns: string[] };

export function UniqueGroups({ candidates, groups, onChange, busy, onSave, dirty }: {
  candidates: string[];
  groups: UniqueGroup[];
  onChange: (groups: UniqueGroup[]) => void;
  busy: boolean;
  onSave?: () => void;
  dirty?: boolean;
}) {
  if (candidates.length < 2 && !groups.length && !dirty) return null;
  return <Card>
    <CardHeader>
      <CardTitle>{tr("unique-groups")}</CardTitle>
      <p className="text-sm text-muted-foreground">{tr("unique-groups-hint")}</p>
    </CardHeader>
    <CardContent className="space-y-3">
      {groups.map(({ columns }, index) => (
        <fieldset key={index} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">{tr("unique-groups")} {index + 1}</legend>
          {candidates.map((name) => <label key={name} className="flex items-center gap-2 text-sm">
            <Checkbox disabled={busy} checked={columns.includes(name)} onCheckedChange={(checked) => {
              const next = checked ? [...columns, name] : columns.filter((column) => column !== name);
              onChange(groups.map((group, i) => i === index ? { columns: next } : group));
            }} />
            {name}
          </label>)}
          <Button type="button" size="sm" variant="ghost" disabled={busy}
            onClick={() => onChange(groups.filter((_, i) => i !== index))}>{tr("common-remove")}</Button>
        </fieldset>
      ))}
      <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={busy || candidates.length < 2}
          onClick={() => onChange([...groups, { columns: [] }])}>{tr("unique-group-add")}</Button>
        {onSave && <Button type="button" disabled={busy || !dirty || groups.some((group) => group.columns.length < 2)}
          onClick={onSave}>{tr("common-save")}</Button>}
      </div>
    </CardContent>
  </Card>;
}
