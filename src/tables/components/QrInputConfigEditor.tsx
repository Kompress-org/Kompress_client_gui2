import { useEffect, useMemo, useState } from "react";
import { QrCode, RotateCcw, Save } from "lucide-react";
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
import { isLaterRevision, type Int64 } from "@/shared/utils/int64";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { uiText } from "@/shared/utils/uiText";

const AUTO_VALUE = "__auto__";

function serializeConfig(config: TableQrInputConfig): string {
  const sorted = [...config.field_mappings]
    .sort((a, b) => a.qr_field.localeCompare(b.qr_field))
    .map((m) => `${m.qr_field}=${m.column_name}`);
  return `${config.enabled ? "1" : "0"}|${sorted.join(",")}`;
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [columns, setColumns] = useState<ColumnInfo[]>([]);
  const [revision, setRevision] = useState<Int64 | null>(null);
  const [savedConfig, setSavedConfig] = useState<TableQrInputConfig>({ enabled: false, field_mappings: [] });
  const [enabled, setEnabled] = useState(false);
  const [mappingByField, setMappingByField] = useState<Partial<Record<QrFieldKey, string>>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      tablesApi.getTableQrInputConfig(profile, table),
      tablesApi.getTableColumnInfo(profile, table),
    ])
      .then(([qrResp, colInfo]) => {
        if (!active) return;
        const cfg: TableQrInputConfig = {
          enabled: Boolean(qrResp.config?.enabled),
          field_mappings: (qrResp.config?.field_mappings ?? []).map((m) => ({
            qr_field: m.qr_field as QrFieldKey,
            column_name: m.column_name,
          })),
        };
        setRevision(qrResp.table_revision);
        setSavedConfig(cfg);
        setEnabled(cfg.enabled);
        const byField: Partial<Record<QrFieldKey, string>> = {};
        for (const m of cfg.field_mappings) {
          byField[m.qr_field] = m.column_name;
        }
        setMappingByField(byField);
        setColumns(writableQrColumns(colInfo));
      })
      .catch((cause) => {
        if (active) setError(translateError(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [profile, table]);

  const currentConfig: TableQrInputConfig = useMemo(() => {
    const field_mappings = QR_FIELD_KEYS
      .filter((key) => Boolean(mappingByField[key]))
      .map((key) => ({ qr_field: key, column_name: mappingByField[key]! }));
    return { enabled, field_mappings };
  }, [enabled, mappingByField]);

  const dirty = serializeConfig(currentConfig) !== serializeConfig(savedConfig);
  const usedColumns = useMemo(() => new Set(Object.values(mappingByField).filter(Boolean) as string[]), [mappingByField]);

  useEffect(() => {
    if (!tableRevision) return;
    setRevision((current) => (current !== null && isLaterRevision(tableRevision, current) ? tableRevision : current));
  }, [tableRevision]);

  useEffect(() => registerUnsavedDiscardHandler(() => {
    setEnabled(savedConfig.enabled);
    const byField: Partial<Record<QrFieldKey, string>> = {};
    for (const m of savedConfig.field_mappings) {
      byField[m.qr_field] = m.column_name;
    }
    setMappingByField(byField);
    setError("");
  }), [savedConfig]);

  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);

  function setFieldColumn(field: QrFieldKey, column: string) {
    setMappingByField((prev) => {
      const next = { ...prev };
      if (!column || column === AUTO_VALUE) {
        delete next[field];
      } else {
        next[field] = column;
      }
      return next;
    });
  }

  function handleReset() {
    setEnabled(savedConfig.enabled);
    const byField: Partial<Record<QrFieldKey, string>> = {};
    for (const m of savedConfig.field_mappings) {
      byField[m.qr_field] = m.column_name;
    }
    setMappingByField(byField);
    setError("");
  }

  async function handleSave() {
    if (!canEdit || saving || !dirty || revision === null) return;
    setSaving(true);
    setError("");
    const expectedRevision = revision;
    try {
      const resp = await tablesApi.setTableQrInputConfig(profile, table, currentConfig, expectedRevision);
      const nextSaved: TableQrInputConfig = {
        enabled: Boolean(resp.config?.enabled),
        field_mappings: (resp.config?.field_mappings ?? []).map((m) => ({
          qr_field: m.qr_field as QrFieldKey,
          column_name: m.column_name,
        })),
      };
      setRevision(resp.table_revision);
      setSavedConfig(nextSaved);
      setEnabled(nextSaved.enabled);
      const byField: Partial<Record<QrFieldKey, string>> = {};
      for (const m of nextSaved.field_mappings) {
        byField[m.qr_field] = m.column_name;
      }
      setMappingByField(byField);
      onSaved(resp.table_revision, expectedRevision);
    } catch (cause) {
      setError(translateError(cause));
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
          onCheckedChange={setEnabled}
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
          <Button type="button" size="sm" disabled={!dirty || saving} onClick={() => void handleSave()}>
            <Save className="h-3.5 w-3.5" />
            {saving ? tr("common-saving") : tr("common-save")}
          </Button>
        </div>
      )}
    </div>
  );
}
