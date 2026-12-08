import { useEffect, useMemo, useState } from "react";
import { Check, QrCode, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { translate as tr, translateError } from "@/i18n";
import { tablesApi, type ColumnInfo } from "@/tables/api";
import { CameraQrScanner } from "@/qr_scan/components/CameraQrScanner";
import { decodePayBySquareTsv, type QrDecodeResult } from "@/qr_scan/lib/qrImageDecoder";
import { looksLikePayBySquare } from "@/qr_scan/lib/payBySquare";
import { parseQrPayload, type ParsedQrData, type QrPayloadFormat } from "@/qr_scan/lib/qrPayloadParser";
import {
  buildRecordPayload,
  loadSavedQrMapping,
  saveQrMapping,
  suggestQrColumnMappings,
  writableQrColumns,
  type QrColumnMapping,
} from "@/qr_scan/lib/qrTableMapping";
import {
  QR_FIELD_LABEL_KEYS,
  serverQrMappingRecord,
  type QrFieldKey,
  type TableQrInputConfig,
} from "@/qr_scan/lib/qrTableConfig";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";

const UNMAPPED_VALUE = "__unmapped__";

const FORMAT_LABELS: Record<QrPayloadFormat, string> = {
  pay_by_square: "qr-scan-format-pay-by-square",
  spayd: "qr-scan-format-spayd",
  epc_qr: "qr-scan-format-epc",
  ekasa: "qr-scan-format-ekasa",
  json: "qr-scan-format-json",
  key_value: "qr-scan-format-key-value",
  text: "qr-scan-format-text",
};

function fieldLabel(key: string): string {
  const translationKey = QR_FIELD_LABEL_KEYS[key as QrFieldKey];
  return translationKey ? tr(translationKey) : key;
}

export function QrScanRecordDialog({
  open,
  onOpenChange,
  profile,
  metadataProfile,
  table,
  qrConfig,
  onApplyValues,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: string;
  metadataProfile: string;
  table: string;
  qrConfig: TableQrInputConfig;
  onApplyValues: (valuesByColumn: Record<string, string>) => boolean;
}) {
  const [columns, setColumns] = useState<ColumnInfo[]>([]);
  const [parsed, setParsed] = useState<ParsedQrData | null>(null);
  const [mapping, setMapping] = useState<QrColumnMapping>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const writableColumns = useMemo(() => writableQrColumns(columns), [columns]);
  const serverDefaults = useMemo(() => serverQrMappingRecord(qrConfig), [qrConfig]);

  useEffect(() => {
    if (!open) {
      setColumns([]);
      setParsed(null);
      setOverrides({});
      setError("");
      return;
    }
    let active = true;
    setColumns([]);
    tablesApi
      .getTableColumnInfo(profile, table, metadataProfile)
      .then((info) => {
        if (active) setColumns(info);
      })
      .catch((cause) => {
        if (active) setError(translateError(cause));
      });
    return () => {
      active = false;
    };
  }, [open, profile, metadataProfile, table]);

  useEffect(() => {
    if (!parsed || columns.length === 0) return;
    const saved = loadSavedQrMapping(profile, table);
    setMapping(suggestQrColumnMappings(parsed, columns, saved, serverDefaults));
  }, [parsed, columns, profile, table, serverDefaults]);

  const payload = useMemo(
    () => (parsed ? buildRecordPayload(parsed.entries, mapping, overrides) : {}),
    [parsed, mapping, overrides],
  );

  const missingRequiredColumns = useMemo(() => {
    const filled = new Set(Object.keys(payload));
    return writableColumns
      .filter((col) => col.validation?.required && !filled.has(col.name))
      .map((col) => col.name);
  }, [payload, writableColumns]);

  async function handleDecoded(result: QrDecodeResult) {
    setError("");
    try {
      let pbsTsv: string | null = null;
      if (looksLikePayBySquare(result.text)) {
        try {
          pbsTsv = await decodePayBySquareTsv(result.text);
        } catch {
          pbsTsv = null;
        }
      }
      const next = parseQrPayload(result.text, pbsTsv);
      setParsed(next);
      setOverrides({});
      toast.success(tr("qr-scan-decoded-toast"));
    } catch (cause) {
      setError(translateError(cause));
    }
  }

  function handleMappingChange(fieldKey: string, columnName: string) {
    setMapping((prev) => {
      const next = { ...prev };
      if (columnName === UNMAPPED_VALUE) {
        delete next[fieldKey];
      } else {
        for (const [k, v] of Object.entries(next)) {
          if (k !== fieldKey && v === columnName) delete next[k];
        }
        next[fieldKey] = columnName;
      }
      saveQrMapping(profile, table, next);
      return next;
    });
  }

  function handleApply() {
    if (Object.keys(payload).length === 0) return;
    if (onApplyValues(payload)) {
      onOpenChange(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary-text" />
            {tr("qr-scan-dialog-title", { table })}
          </DialogTitle>
          <DialogDescription>{tr("qr-scan-dialog-description")}</DialogDescription>
        </DialogHeader>

        {error && <ErrorAlert>{error}</ErrorAlert>}

        {!parsed ? (
          <CameraQrScanner onDecoded={(result) => void handleDecoded(result)} />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="secondary">{tr(FORMAT_LABELS[parsed.format])}</Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setParsed(null);
                  setOverrides({});
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {tr("qr-scan-scan-another")}
              </Button>
            </div>

            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-36">{tr("qr-scan-col-field")}</TableHead>
                    <TableHead>{tr("qr-scan-col-value")}</TableHead>
                    <TableHead className="w-44">{tr("qr-scan-col-target")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsed.entries.map((entry) => (
                    <TableRow key={entry.key}>
                      <TableCell className="text-xs font-medium">{fieldLabel(entry.key)}</TableCell>
                      <TableCell>
                        {entry.kind === "date" ? (
                          <Input
                            type="date"
                            className="h-8 text-xs"
                            value={overrides[entry.key] ?? entry.value}
                            onChange={(e) => setOverrides((prev) => ({ ...prev, [entry.key]: e.target.value }))}
                          />
                        ) : (
                          <Input
                            className="h-8 text-xs"
                            value={overrides[entry.key] ?? entry.value}
                            onChange={(e) => setOverrides((prev) => ({ ...prev, [entry.key]: e.target.value }))}
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={mapping[entry.key] || UNMAPPED_VALUE}
                          onValueChange={(value) => handleMappingChange(entry.key, value)}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={UNMAPPED_VALUE}>{tr("qr-scan-unmapped")}</SelectItem>
                            {writableColumns.map((col) => (
                              <SelectItem key={col.name} value={col.name}>
                                {col.name} ({col.declared_type})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {missingRequiredColumns.length > 0 && (
              <FeedbackAlert tone="warning">
                {tr("qr-scan-missing-required", { columns: missingRequiredColumns.join(", ") })}
              </FeedbackAlert>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {tr("common-cancel")}
              </Button>
              <Button type="button" disabled={Object.keys(payload).length === 0} onClick={handleApply}>
                <Check className="h-4 w-4" />
                {tr("qr-scan-apply-to-record")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
