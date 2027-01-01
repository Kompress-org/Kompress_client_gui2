import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QrCode, RotateCcw, Save } from "lucide-react";
import { ConnectionErrorCode, grpcErrorCode } from "@/connection_management/recovery";
import { translate as tr, translateError } from "@/i18n";
import { tablesApi, type ColumnInfo } from "@/tables/api";
import { writableQrColumns } from "@/qr_scan/lib/qrTableMapping";
import {
  QR_FIELD_KEYS,
  QR_FIELD_LABEL_KEYS,
  type QrFieldKey,
  type TableQrInputConfig,
} from "@/qr_scan/lib/qrTableConfig";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Skeleton } from "@/shared/ui/skeleton";
import { Switch } from "@/shared/ui/switch";
import type { Int64 } from "@/shared/utils/int64";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { uiText } from "@/shared/utils/uiText";
import { SettingsConflict, SettingsOutdated, type SettingDifference } from "@/tables/components/SettingsConflict";
import {
  keepEditedSettings, openSettings, outdateSettings, refreshSettings, settingsBehind, settingsCurrent, settingsDirty, takeSavedSettings,
  type EditedSettings, type SettingsRules,
} from "@/tables/lib/editedSettings";

const AUTO_VALUE = "__auto__";

function serializeConfig(config: TableQrInputConfig): string {
  const sorted = [...config.field_mappings]
    .sort((a, b) => a.qr_field.localeCompare(b.qr_field))
    .map((m) => `${m.qr_field}=${m.column_name}`);
  return `${config.enabled ? "1" : "0"}|${sorted.join(",")}`;
}

type SavedQr = { config: TableQrInputConfig; revision: Int64; columns: ColumnInfo[] };

const RULES: SettingsRules<SavedQr, TableQrInputConfig> = {
  revision: (saved) => saved.revision,
  draft: (saved) => saved.config,
  same: (left, right) => serializeConfig(left) === serializeConfig(right),
};

function qrConfig(config: { enabled: boolean; field_mappings: { qr_field: string; column_name: string }[] }): TableQrInputConfig {
  return { enabled: config.enabled, field_mappings: config.field_mappings.map((m) => ({ qr_field: m.qr_field as QrFieldKey, column_name: m.column_name })) };
}

async function readQr(profile: string, table: string): Promise<SavedQr> {
  const [saved, columns] = await Promise.all([
    tablesApi.getTableQrInputConfig(profile, table),
    tablesApi.getTableColumnInfo(profile, table),
  ]);
  return { config: qrConfig(saved.config), revision: saved.table_revision, columns: writableQrColumns(columns) };
}

function qrDifferences(saved: TableQrInputConfig, edited: TableQrInputConfig): SettingDifference[] {
  const column = (config: TableQrInputConfig, field: QrFieldKey) => config.field_mappings.find((m) => m.qr_field === field)?.column_name ?? "";
  const yes = (enabled: boolean) => tr(enabled ? "common-yes" : "common-no");
  return [
    { name: tr("qr-config-enable-label"), saved: yes(saved.enabled), edited: yes(edited.enabled) },
    ...QR_FIELD_KEYS.map((field) => ({ name: tr(QR_FIELD_LABEL_KEYS[field]), saved: column(saved, field), edited: column(edited, field) })),
  ].filter((difference) => difference.saved !== difference.edited);
}

export function QrInputConfigEditor({
  profile,
  table,
  tableRevision,
  canEdit,
  onSaved,
}: {
  profile: string;
  table: string;
  tableRevision?: Int64;
  canEdit: boolean;
  onSaved: (writtenTableRevision: Int64, expectedTableRevision: Int64) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<EditedSettings<SavedQr, TableQrInputConfig> | null>(null);
  const request = useRef(0);

  const read = useCallback(async () => {
    const ticket = ++request.current;
    setReading(true);
    try {
      const now = await readQr(profile, table);
      if (request.current === ticket) setView((current) => current ? refreshSettings(RULES, current, now) : openSettings(RULES, now));
    } catch (cause) {
      if (request.current === ticket) setError(translateError(cause));
    } finally {
      if (request.current === ticket) {
        setReading(false);
        setLoading(false);
      }
    }
  }, [profile, table]);

  useEffect(() => {
    setLoading(true);
    setError("");
    setView(null);
    void read();
    return () => { request.current += 1; };
  }, [read]);

  const dirty = !!view && settingsDirty(RULES, view);
  const canSave = canEdit && !saving && !reading && dirty && !!view && settingsCurrent(view);
  const enabled = view?.draft.enabled ?? false;
  const columns = (view?.conflict ?? view?.saved)?.columns ?? [];
  const mappingByField: Partial<Record<QrFieldKey, string>> = useMemo(
    () => Object.fromEntries((view?.draft.field_mappings ?? []).map((m) => [m.qr_field, m.column_name])), [view?.draft]);
  const usedColumns = useMemo(() => new Set(Object.values(mappingByField).filter(Boolean) as string[]), [mappingByField]);

  // A later revision only says that the table changed. What is saved now has to be read.
  const behind = !!view && !!tableRevision && settingsBehind(RULES, view, tableRevision);
  useEffect(() => {
    if (!behind) return;
    setView((current) => current && outdateSettings(current));
    void read();
  }, [behind, tableRevision, read]);

  useEffect(() => registerUnsavedDiscardHandler(() => {
    setView((current) => current && takeSavedSettings(RULES, current));
    setError("");
  }), []);

  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);

  function change(draft: (current: TableQrInputConfig) => TableQrInputConfig) {
    setView((current) => current && { ...current, draft: draft(current.draft) });
  }

  function setFieldColumn(field: QrFieldKey, column: string) {
    change((current) => {
      const others = current.field_mappings.filter((mapping) => mapping.qr_field !== field);
      return { ...current, field_mappings: !column || column === AUTO_VALUE ? others : [...others, { qr_field: field, column_name: column }] };
    });
  }

  function handleReset() {
    setView((current) => current && takeSavedSettings(RULES, current));
    setError("");
  }

  async function handleSave() {
    if (!canSave || !view) return;
    setSaving(true);
    setError("");
    const expectedRevision = view.saved.revision;
    try {
      const resp = await tablesApi.setTableQrInputConfig(profile, table, view.draft, expectedRevision);
      request.current += 1;
      setReading(false);
      setView((current) => current && openSettings(RULES, { ...current.saved, config: qrConfig(resp.config), revision: resp.table_revision }));
      onSaved(resp.table_revision, expectedRevision);
    } catch (cause) {
      setError(translateError(cause));
      // The edits stay. Whoever saves them next has seen what is saved now.
      const code = grpcErrorCode(cause);
      if (code === ConnectionErrorCode.FailedPrecondition || code === ConnectionErrorCode.Aborted) {
        setView((current) => current && outdateSettings(current));
        void read();
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-dirty={dirty || undefined}>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {view?.outdated && (dirty || !reading) && <SettingsOutdated reading={reading} onRefresh={() => { setError(""); return read(); }} />}
      {view?.conflict && <SettingsConflict differences={qrDifferences(view.conflict.config, view.draft)} disabled={saving}
        onTakeSaved={handleReset} onKeepEdited={() => { setView((current) => current && keepEditedSettings(current)); setError(""); }} />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3">
        <div className="space-y-0.5">
          <Label htmlFor="qr-input-enabled" className="flex items-center gap-2 text-sm font-medium">
            <QrCode className="h-4 w-4 text-primary-text" />
            {tr("qr-config-enable-label")}
          </Label>
          <p className={uiText.help}>{tr("qr-config-enable-hint")}</p>
        </div>
        <Switch
          id="qr-input-enabled"
          checked={enabled}
          disabled={!canEdit || saving}
          onCheckedChange={(enabled) => change((current) => ({ ...current, enabled }))}
        />
      </div>

      {enabled && (
        <div className="space-y-2.5">
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{tr("qr-config-mappings-heading")}</p>
            <p className={uiText.help}>{tr("qr-config-mappings-hint")}</p>
          </div>
          {columns.length === 0 ? (
            <p className={uiText.help}>{tr("qr-config-no-writable-columns")}</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {QR_FIELD_KEYS.map((fieldKey) => {
                const selected = mappingByField[fieldKey] ?? "";
                return (
                  <div
                    key={fieldKey}
                    className="flex items-center justify-between gap-2 rounded-md border bg-background px-2.5 py-1.5"
                  >
                    <Label className="min-w-0 truncate text-xs font-medium" htmlFor={`qr-map-${fieldKey}`}>
                      {tr(QR_FIELD_LABEL_KEYS[fieldKey])}
                    </Label>
                    <Select
                      value={selected || AUTO_VALUE}
                      disabled={!canEdit || saving}
                      onValueChange={(value) => setFieldColumn(fieldKey, value)}
                    >
                      <SelectTrigger id={`qr-map-${fieldKey}`} className="h-8 w-44 shrink-0 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={AUTO_VALUE}>{tr("qr-config-auto-match")}</SelectItem>
                        {columns.map((col) => {
                          const takenElsewhere = usedColumns.has(col.name) && selected !== col.name;
                          return (
                            <SelectItem key={col.name} value={col.name} disabled={takenElsewhere}>
                              {col.name}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" size="sm" disabled={!dirty || saving} onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            {tr("common-discard")}
          </Button>
          <Button type="button" size="sm" disabled={!canSave} onClick={() => void handleSave()}>
            <Save className="h-3.5 w-3.5" />
            {saving ? tr("common-saving") : tr("common-save")}
          </Button>
        </div>
      )}
    </div>
  );
}
