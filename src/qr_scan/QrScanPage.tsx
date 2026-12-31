import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, ExternalLink, QrCode, RotateCcw, Send, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { CameraQrScanner } from "@/qr_scan/components/CameraQrScanner";
import { decodePayBySquareTsv, type QrDecodeResult } from "@/qr_scan/lib/qrImageDecoder";
import { looksLikePayBySquare } from "@/qr_scan/lib/payBySquare";
import { parseQrPayload, type ParsedQrData, type QrPayloadFormat } from "@/qr_scan/lib/qrPayloadParser";
import {
  resolveQrScanProfile,
  selectQrTargetTable,
  serverQrMappingRecord,
} from "@/qr_scan/lib/qrTableConfig";
import { useQrEnabledTables } from "@/qr_scan/lib/useQrTables";
import {
  buildRecordPayload, editedQrValues, qrSubmissionIssues,
  qrRecordWrites,
  loadSavedQrMapping,
  suggestQrColumnMappings,
  writableQrColumns,
  type QrColumnMapping,
} from "@/qr_scan/lib/qrTableMapping";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { requestConfirm } from "@/shared/utils/confirmService";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { changeQrMapping, discardQrEdits, qrConfirmation } from "./lib/qrConfirmation";
import { recordsApi } from "@/records/api";
import { confirmDates } from "@/records/outsidePeriod/confirmDates";
import { datesToSave } from "@/records/outsidePeriod/datesToSave";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageLayout } from "@/shared/layout/PageLayout";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { tablesApi, type ColumnInfo } from "@/tables/api";
import { inActiveProfile } from "@/workspace/profile_switch/activeProfile";
import { canOpenRecord, openInProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { recordSearchProfile } from "@/records/lib/searchProfile";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";

const UNMAPPED = "__unmapped__";

function formatBadgeLabel(format: QrPayloadFormat): string {
  switch (format) {
    case "pay_by_square": return tr("qr-scan-format-pay-by-square");
    case "spayd": return tr("qr-scan-format-spayd");
    case "epc_qr": return tr("qr-scan-format-epc");
    case "ekasa": return tr("qr-scan-format-ekasa");
    case "json": return tr("qr-scan-format-json");
    case "key_value": return tr("qr-scan-format-key-value");
    case "text": return tr("qr-scan-format-text");
  }
}

function fieldLabel(fieldKey: string): string {
  switch (fieldKey) {
    case "invoice_id": return tr("qr-scan-field-invoice-id");
    case "amount": return tr("qr-scan-field-amount");
    case "currency": return tr("qr-scan-field-currency");
    case "due_date": return tr("qr-scan-field-due-date");
    case "issue_date": return tr("qr-scan-field-issue-date");
    case "tax_date": return tr("qr-scan-field-tax-date");
    case "variable_symbol": return tr("qr-scan-field-variable-symbol");
    case "constant_symbol": return tr("qr-scan-field-constant-symbol");
    case "specific_symbol": return tr("qr-scan-field-specific-symbol");
    case "reference": return tr("qr-scan-field-reference");
    case "iban": return tr("qr-scan-field-iban");
    case "bic": return tr("qr-scan-field-bic");
    case "beneficiary_name": return tr("qr-scan-field-beneficiary");
    case "beneficiary_address": return tr("qr-scan-field-beneficiary-address");
    case "supplier_ico": return tr("qr-scan-field-supplier-ico");
    case "supplier_vat_id": return tr("qr-scan-field-supplier-vat-id");
    case "receipt_id": return tr("qr-scan-field-receipt-id");
    case "note": return tr("qr-scan-field-note");
    case "purpose": return tr("qr-scan-field-purpose");
    case "raw_payload": return tr("qr-scan-field-raw");
    default: return fieldKey;
  }
}

export default function QrScanPage() {
  const ws = useWorkspace();
  const auth = useAuth();
  const session = useWorkspaceSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const requestedProfile = searchParams.get("profile") ?? "";
  const requestedTable = requestedProfile && !inActiveProfile(requestedProfile, ws.selectedProfile) ? "" : searchParams.get("table") ?? "";
  const profile = resolveQrScanProfile(requestedProfile, ws.selectedProfile);
  const qrEnabledEntries = useQrEnabledTables(profile);
  const insertableTables = useMemo(() => qrEnabledEntries.map((entry) => entry.name), [qrEnabledEntries]);
  const canConfigureTables = canManage(auth.permissions, STRUCT_TABLE);
  const appliedRequestedRef = useRef("");

  const [targetTable, setTargetTable] = useState<string>("");
  const selectedEntry = useMemo(
    () => qrEnabledEntries.find((entry) => entry.name === targetTable) ?? null,
    [qrEnabledEntries, targetTable],
  );
  const targetProfile = selectedEntry?.profile || profile;
  const serverDefaults = useMemo(() => serverQrMappingRecord(selectedEntry?.config), [selectedEntry]);
  const [columns, setColumns] = useState<ColumnInfo[]>([]);
  const [columnsLoading, setColumnsLoading] = useState(false);
  const [columnsError, setColumnsError] = useState<string | null>(null);

  const [parsed, setParsed] = useState<ParsedQrData | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mapping, setMapping] = useState<QrColumnMapping>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdRecord, setCreatedRecord] = useState<{ profile: string; table: string; id: string } | null>(null);

  const [submittedValues, setSubmittedValues] = useState<Record<string, string> | null>(null);
  const dirty = editedQrValues(parsed, overrides, submittedValues);
  const guard = useDraftAction([session, targetProfile, targetTable, selectedEntry, columns, parsed, mapping, overrides, submitting, createdRecord]);
  useEffect(() => registerUnsavedDiscardHandler(() => setOverrides(submittedValues ?? {})), [submittedValues]);

  // Pick a sensible default target table whenever the profile or enabled table list changes.
  useEffect(() => {
    const requestKey = requestedTable ? `${requestedProfile}\0${requestedTable}` : "";
    const pendingRequested = requestKey && appliedRequestedRef.current !== requestKey ? requestedTable : null;
    if (pendingRequested && insertableTables.includes(pendingRequested)) {
      appliedRequestedRef.current = requestKey;
    }
    setTargetTable((current) => selectQrTargetTable(insertableTables, current, pendingRequested, ws.selectedTable));
  }, [insertableTables, requestedProfile, requestedTable, ws.selectedTable]);

  // Load column metadata for the selected target table.
  useEffect(() => {
    if (!targetProfile || !targetTable) {
      setColumns([]);
      setColumnsError(null);
      return;
    }
    let cancelled = false;
    setColumns([]);
    setColumnsLoading(true);
    setColumnsError(null);
    void tablesApi.getTableColumnInfo(targetProfile, targetTable, profile || targetProfile)
      .then((info) => {
        if (cancelled) return;
        setColumns(info);
      })
      .catch((error) => {
        if (cancelled) return;
        setColumns([]);
        setColumnsError(translateError(error));
      })
      .finally(() => {
        if (!cancelled) setColumnsLoading(false);
      });
    return () => { cancelled = true; };
  }, [profile, targetProfile, targetTable]);

  const writableColumns = useMemo(() => writableQrColumns(columns), [columns]);

  // Recompute suggested column mappings whenever a new QR is scanned or the target table changes.
  useEffect(() => {
    if (!parsed || !targetProfile || !targetTable || writableColumns.length === 0) return;
    const saved = loadSavedQrMapping(targetProfile, targetTable);
    setMapping(suggestQrColumnMappings(parsed, writableColumns, saved, serverDefaults));
  }, [parsed, targetProfile, targetTable, writableColumns, serverDefaults]);

  const handleDecoded = (result: QrDecodeResult, nextPreviewUrl: string | null) => {
    if (submitting) return Promise.resolve(false);
    let pbsTsv: string | null = null;
    return guard(async () => {
      if (looksLikePayBySquare(result.text)) {
        try {
          pbsTsv = await decodePayBySquareTsv(result.text);
        } catch {
          pbsTsv = null;
        }
      }
      const warning = discardQrEdits(targetTable, dirty);
      return !warning || await requestConfirm(warning);
    }, () => {
      const nextParsed = parseQrPayload(result.text, pbsTsv);
      setSubmittedValues(null);
      setParsed(nextParsed);
      setPreviewUrl(nextPreviewUrl);
      setOverrides({});
      setSubmitError(null);
      setCreatedRecord(null);
      toast.success(tr("qr-scan-decoded-toast"));
    });
  };

  const handleMappingChange = (fieldKey: string, nextColumn: string) => {
    const value = nextColumn === UNMAPPED ? "" : nextColumn;
    if (!targetProfile || !targetTable || submitting) return;
    const change = changeQrMapping(targetProfile, targetTable, mapping, fieldKey, value, fieldLabel, setMapping);
    void guard(change.warning, change.apply);
  };

  const handleValueChange = (fieldKey: string, value: string) => {
    setOverrides((current) => ({ ...current, [fieldKey]: value }));
  };

  const mappedPayload = useMemo(
    () => (parsed ? buildRecordPayload(parsed.entries, mapping, overrides) : {}),
    [parsed, mapping, overrides],
  );
  const mappedCount = Object.keys(mappedPayload).length;

  const issues = qrSubmissionIssues(parsed, mapping, mappedPayload, writableColumns);
  const missingRequiredColumns = issues.missing;
  const canSend = !!(parsed && selectedEntry && targetProfile && targetTable && mappedCount && !submitting && !columnsLoading
    && Object.keys(mappedPayload).every(name => writableColumns.some(col => col.name === name)));
  const handleSend = () => {
    if (!canSend) return;
    const warning = qrConfirmation(targetTable, issues, fieldLabel, tr("qr-scan-send"));
    const dates = datesToSave(qrRecordWrites(mappedPayload, writableColumns),
      writableColumns.map((column) => ({ name: column.name, label: column.name, type: column.declared_type })));
    setSubmitError(null);
    return guard(async (isCurrent) => {
      if (warning && !(await requestConfirm(warning) && isCurrent())) return false;
      return confirmDates(recordSearchProfile(targetProfile, profile), dates, isCurrent);
    }, submit).catch((error) => setSubmitError(translateError(error)));
  };
  async function submit() {
    if (!session?.isCurrent()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const response = await recordsApi.createRecord(recordSearchProfile(targetProfile, profile), targetTable, qrRecordWrites(mappedPayload, writableColumns));
      const insertedId = String(response?.inserted_id ?? response?.id ?? "");
      session?.recordCount(targetProfile, targetTable).invalidate();
      ws.bumpRecordDataRevision();
      setSubmittedValues(overrides);
      setCreatedRecord({ profile: targetProfile, table: targetTable, id: insertedId });
      toast.success(
        insertedId
          ? tr("qr-scan-sent-with-id", { table: targetTable, id: insertedId })
          : tr("qr-scan-sent", { table: targetTable }),
      );
    } catch (error) {
      setSubmitError(translateError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => guard(discardQrEdits(targetTable, dirty), () => {
    setSubmittedValues(null);
    setParsed(null);
    setPreviewUrl(null);
    setOverrides({});
    setSubmitError(null);
    setCreatedRecord(null);
  });

  const handleOpenCreatedRecord = async () => {
    if (!createdRecord) return;
    const { profile: owner, table, id } = createdRecord;
    if (!canOpenRecord(owner, table, id || undefined)) {
      toast.error(tr("msg-cannot-open-the-selected-record"));
      return;
    }
    if (await openInProfile(owner, () => id ? ws.openExactRecord(owner, table, id) : ws.openRecordBuffer(owner, table))) navigate("/record");
  };

  return (
    <PageLayout data-dirty={dirty || undefined}>
      <PageHeader
        title={tr("qr-scan-title")}
        description={tr("qr-scan-description")}
      />

      {!profile && (
        <FeedbackAlert tone="warning">{tr("qr-scan-no-profile")}</FeedbackAlert>
      )}

      {profile && insertableTables.length === 0 && (
        <FeedbackAlert tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{tr("qr-scan-no-enabled-tables")}</span>
            {canConfigureTables && (
              <Button type="button" size="sm" variant="outline" onClick={() => void guard(discardQrEdits(targetTable, dirty), () => { navigate("/table-settings/data-entry"); })}>
                <Settings2 className="h-3.5 w-3.5" />
                {tr("qr-scan-open-table-settings")}
              </Button>
            )}
          </div>
        </FeedbackAlert>
      )}

      {insertableTables.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <QrCode className="size-4" aria-hidden="true" />
              {tr("qr-scan-capture-heading")}
            </CardTitle>
            <CardDescription>{tr("qr-scan-capture-description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <CameraQrScanner onDecoded={handleDecoded} disabled={submitting} />
          </CardContent>
        </Card>
      )}

      {parsed && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">{tr("qr-scan-result-heading")}</CardTitle>
                <Badge variant="secondary">{formatBadgeLabel(parsed.format)}</Badge>
              </div>
              <CardDescription>{tr("qr-scan-result-description")}</CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={handleReset} disabled={submitting}>
              <RotateCcw />
              {tr("qr-scan-scan-another")}
            </Button>
          </CardHeader>

          <CardContent className="space-y-4">
            {previewUrl && (
              <div className="flex items-center gap-3 rounded-md border bg-muted/20 p-2">
                <img
                  src={previewUrl}
                  alt={tr("qr-scan-photo-alt")}
                  className="h-16 w-16 shrink-0 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-muted-foreground">{tr("qr-scan-raw-preview")}</div>
                  <div className="truncate font-mono text-xs">{parsed.raw}</div>
                </div>
              </div>
            )}

            <div className="grid gap-2 sm:max-w-sm">
              <Label htmlFor="qr-target-table">{tr("qr-scan-target-table")}</Label>
              <Select
                value={targetTable}
                onValueChange={setTargetTable}
                disabled={submitting || insertableTables.length === 0}
              >
                <SelectTrigger id="qr-target-table">
                  <SelectValue placeholder={tr("qr-scan-select-table")} />
                </SelectTrigger>
                <SelectContent>
                  {insertableTables.map((table) => (
                    <SelectItem key={table} value={table}>{table}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {columnsError && <ErrorAlert>{columnsError}</ErrorAlert>}

            {!columnsLoading && writableColumns.length > 0 && (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[180px]">{tr("qr-scan-col-field")}</TableHead>
                      <TableHead>{tr("qr-scan-col-value")}</TableHead>
                      <TableHead className="w-[220px]">{tr("qr-scan-col-target")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsed.entries.map((entry) => {
                      const currentValue = overrides[entry.key] ?? entry.value;
                      const selectedColumn = mapping[entry.key] || UNMAPPED;
                      return (
                        <TableRow key={entry.key}>
                          <TableCell className="align-middle text-xs font-medium">
                            {fieldLabel(entry.key)}
                          </TableCell>
                          <TableCell className="align-middle">
                            {entry.kind === "date" ? (
                              <Input
                                type="date"
                                value={currentValue}
                                disabled={submitting}
                                onChange={(event) => handleValueChange(entry.key, event.target.value)}
                              />
                            ) : (
                              <Input
                                value={currentValue}
                                disabled={submitting}
                                onChange={(event) => handleValueChange(entry.key, event.target.value)}
                              />
                            )}
                          </TableCell>
                          <TableCell className="align-middle">
                            <Select
                              value={selectedColumn}
                              onValueChange={(value) => handleMappingChange(entry.key, value)}
                              disabled={submitting}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={UNMAPPED}>{tr("qr-scan-unmapped")}</SelectItem>
                                {writableColumns.map((col) => (
                                  <SelectItem key={col.name} value={col.name}>
                                    {col.name} ({col.declared_type})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {missingRequiredColumns.length > 0 && (
              <FeedbackAlert tone="warning">
                {tr("qr-scan-missing-required", { columns: missingRequiredColumns.join(", ") })}
              </FeedbackAlert>
            )}

            {submitError && <ErrorAlert>{submitError}</ErrorAlert>}

            {createdRecord && (
              <FeedbackAlert tone="success">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                    {createdRecord.id
                      ? tr("qr-scan-sent-with-id", { table: createdRecord.table, id: createdRecord.id })
                      : tr("qr-scan-sent", { table: createdRecord.table })}
                  </span>
                  <Button type="button" variant="outline" size="sm" onClick={() => void guard(discardQrEdits(targetTable, dirty), handleOpenCreatedRecord)}>
                    <ExternalLink />
                    {tr("qr-scan-open-record")}
                  </Button>
                </div>
              </FeedbackAlert>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                disabled={!canSend}
                onClick={() => void handleSend()}
              >
                <Send />
                {submitting ? tr("qr-scan-sending") : tr("qr-scan-send")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </PageLayout>
  );
}
