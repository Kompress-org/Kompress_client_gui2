import { useEffect, useRef, useState } from "react";
import { useGuardedAction } from "@/shared/utils/useGuardedAction";
import { moduleChanges } from "./moduleChanges";
import { workspaceApi } from "@/workspace/api";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { invalidateModuleConfiguration, useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { BANK_RECONCILIATION_MODULE, COMPANY_DIRECTORY_MODULE, COMPANIES_MODULE, COMPANIES_SK_MODULE, COMPANIES_CZ_MODULE, ACCOUNTING_MODULE, EXCHANGE_RATES_MODULE, PRICING_MODULE, INVENTORY_VALUATION_MODULE, FINANCIAL_REPORTS_MODULE, moduleDataDescription, moduleDataExportKey, moduleScopeKey, sameModuleSelection, selectModule, validModuleScope, type ModuleDataAccessRequest, type ModuleScope } from "@/modules/shared/modules";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { PendingLabel } from "@/shared/ui/pending-label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { useAuth } from "@/auth/store";
import { useConnection } from "@/connection_management/store";
import { confirmDiscardUnsavedChanges, registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { uiText } from "@/shared/utils/uiText";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Hint } from "@/shared/ui/hint";

export function moduleLabel(id: string): string {
  if (id === "single_entry") return tr("single-entry-title");
  if (id === "eshop") return tr("eshop-title");
  if (id === "sales") return tr("sales-title");
  if (id === "xml") return tr("modules-xml");
  if (id === "einvoicing") return tr("einvoicing-title");
  if (id === "connect_tables") return tr("connect-title");
  if (id === "warehouse_dispatch") return tr("warehouse-title");
  if (id === "legal_archive") return tr("legal-archive-title");
  if (id === "posting_templates") return tr("posting-templates-admin-title");
  if (id === COMPANIES_SK_MODULE) return tr("modules-companies-sk");
  if (id === COMPANIES_CZ_MODULE) return tr("modules-companies-cz");
  if (id === COMPANY_DIRECTORY_MODULE) return tr("modules-company-directory");
  if (id === COMPANIES_MODULE) return tr("modules-companies");
  if (id === ACCOUNTING_MODULE) return tr("modules-accounting");
  if (id === EXCHANGE_RATES_MODULE) return tr("modules-exchange-rates");
  if (id === BANK_RECONCILIATION_MODULE) return tr("bank-title");
  if (id === PRICING_MODULE) return tr("modules-pricing");
  if (id === INVENTORY_VALUATION_MODULE) return tr("modules-inventory-valuation");
  if (id === FINANCIAL_REPORTS_MODULE) return tr("modules-financial-reports");
  return id;
}

export function ModuleSettings({ scope, onSaved, suggestedCurrency }: { scope: ModuleScope; onSaved?: () => void; suggestedCurrency?: string }) {
  const auth = useAuth();
  const endpoint = useConnection((connection) => connection.endpoint);
  return <ModuleSettingsScope key={JSON.stringify([moduleScopeKey(scope), auth.serverId, auth.userId, auth.authenticated, endpoint])} scope={scope} onSaved={onSaved} suggestedCurrency={suggestedCurrency} />;
}

function ModuleSettingsScope({ scope, onSaved, suggestedCurrency }: { scope: ModuleScope; onSaved?: () => void; suggestedCurrency?: string }) {
  const { language } = useTranslation();
  const modules = useModuleConfiguration(scope);
  const [lastConfiguration, setLastConfiguration] = useState(modules.configuration);
  const [selected, setSelected] = useState<string[]>([]);
  const [currency, setCurrency] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (modules.configuration) {
      setLastConfiguration(modules.configuration);
      setSelected(modules.configuration.selected_modules);
      setCurrency(modules.configuration.accounting_currency);
    }
  }, [modules.configuration]);
  const configuration = modules.configuration ?? lastConfiguration;
  const dirty = !!configuration && (!sameModuleSelection(selected, configuration.selected_modules) || currency !== configuration.accounting_currency);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    setSelected(configuration?.selected_modules ?? []);
    setCurrency(configuration?.accounting_currency ?? "");
    setError("");
  }), [configuration]);

  const guard = useGuardedAction(configuration, modules.loading, modules.error, modules.canInspect, selected, currency);

  function accessText(request: ModuleDataAccessRequest, revoke: boolean) {
    return tr(revoke ? "impact-modules-revoke" : "modules-data-request", {
      requester: moduleLabel(request.requesting_module),
      provider: moduleLabel(request.data_export.id.providing_module),
      data: moduleDataDescription(request.data_export, language),
    });
  }

  async function save(access?: ModuleDataAccessRequest) {
    if (!configuration || saving || modules.loading || modules.error || (!dirty && !access)) return;
    const changes = moduleChanges(configuration, selected, currency, access);
    const action = access
      ? tr(access.granted ? dirty ? "modules-data-save-revoke" : "modules-data-revoke" : dirty ? "modules-data-save-allow" : "modules-data-allow")
      : tr(changes.before !== changes.after ? "impact-modules-change-engine" : changes.lockedCurrency ? "impact-modules-set-currency" : "modules-save");
    const { before, after } = changes;
    await guard(changes.needsReview ? {
      title: action,
      description: scope.kind === "profile" ? tr("impact-modules-profile", { profile: scope.profile_name }) : tr("impact-modules-defaults"),
      children: <div className="max-h-[45vh] space-y-2 overflow-auto break-words text-sm">
        {access && <p>{accessText(access, access.granted)}</p>}
        {before !== after && <p>{tr("impact-modules-engine", {
          before: before ? moduleLabel(before) : tr("grants-none"),
          after: after ? moduleLabel(after) : tr("grants-none"),
        })}</p>}
        {changes.lockedCurrency && scope.kind === "profile" && <p>{tr("impact-currency", { profile: scope.profile_name, currency: changes.lockedCurrency })}</p>}
        {changes.enabled.length > 0 && <p>{tr("impact-modules-enable", { modules: changes.enabled.map(moduleLabel).join(", ") })}</p>}
        {changes.disabled.length > 0 && <p>{tr("impact-modules-disable", { modules: changes.disabled.map(moduleLabel).join(", ") })}</p>}
        {changes.lostAccess.map((request) => <p key={request.requesting_module + ":" + moduleDataExportKey(request.data_export.id)}>{accessText(request, true)}</p>)}
      </div>,
      confirmLabel: action,
      tone: "warning",
    } : null, async () => {
      setSaving(true);
      setError("");
      setSaved(false);
      try {
        const result = await workspaceApi.setModuleConfiguration(scope, selected, currency, changes.updates);
        invalidateModuleConfiguration();
        if (!mounted.current) return;
        setLastConfiguration(result);
        setSelected(result.selected_modules);
        setCurrency(result.accounting_currency);
        setSaved(true);
        onSaved?.();
      } catch (cause) {
        if (mounted.current) setError(translateError(cause));
      } finally {
        if (mounted.current) setSaving(false);
      }
    });
  }

  if (!modules.canInspect) return null;
  return <Card data-dirty={dirty}>
    <CardHeader>
      <CardTitle className="flex items-center gap-1.5">
        {tr(scope.kind === "defaults" ? "modules-defaults-title" : "modules-title")}
        {validModuleScope(scope) && <Hint id={scope.kind === "defaults" ? "modules-global-description" : "modules-profile-description"}
          args={scope.kind === "profile" ? { profile: scope.profile_name } : undefined} />}
      </CardTitle>
      {scope.kind !== "defaults" && !validModuleScope(scope) && <CardDescription>{tr("modules-choose-profile")}</CardDescription>}
    </CardHeader>
    <CardContent className="space-y-4">
      {configuration && <>
        {scope.kind === "profile" && <div className="space-y-2">
          <Label htmlFor="profile-bookkeeping-currency">{tr("builder-accounting-currency")}</Label>
          <Input id="profile-bookkeeping-currency" value={currency} maxLength={3} placeholder="EUR"
            disabled={saving || modules.loading || !!configuration.accounting_currency}
            onChange={(event) => { setCurrency(event.target.value.toUpperCase()); setSaved(false); }} />
          {!configuration.accounting_currency && suggestedCurrency && /^[A-Z]{3}$/.test(suggestedCurrency) && <FeedbackAlert tone="info" descriptionClassName="space-y-2">
              <p>{tr("modules-blueprint-currency-hint", { currency: suggestedCurrency, profile: scope.profile_name })}</p>
              <Button variant="outline" className="max-sm:h-auto max-sm:whitespace-normal" disabled={saving || modules.loading} onClick={() => { setCurrency(suggestedCurrency); setSaved(false); setError(""); }}>
                {tr("modules-use-blueprint-currency", { currency: suggestedCurrency })}
              </Button>
            </FeedbackAlert>}
        </div>}
        <Table>
          <TableHeader><TableRow>
            <TableHead>{tr("modules-module")}</TableHead>
            <TableHead>{tr("modules-selected")}</TableHead>
            <TableHead>{tr("modules-effective")}</TableHead>
          </TableRow></TableHeader>
          <TableBody>{configuration.available_modules.map((id) => <TableRow key={id}>
            <TableCell className="font-medium"><Label htmlFor={`module-${moduleScopeKey(scope)}-${id}`}>{moduleLabel(id)}</Label></TableCell>
            <TableCell><Checkbox id={`module-${moduleScopeKey(scope)}-${id}`} checked={selected.includes(id)} disabled={saving || modules.loading}
              onCheckedChange={(checked) => {
                setSelected((current) => selectModule(configuration, current, id, checked === true));
                setSaved(false);
                setError("");
              }} /></TableCell>
            <TableCell><Badge variant={configuration.effective_modules.includes(id) ? "default" : "secondary"}>
              {tr(configuration.effective_modules.includes(id) ? "modules-enabled" : "modules-disabled")}
            </Badge></TableCell>
          </TableRow>)}</TableBody>
        </Table>
        <div className="space-y-3" aria-live="polite">
          {configuration.data_access_requests.filter((request) => selected.includes(request.requesting_module)).map((request) => (
            <Alert key={`${request.requesting_module}:${moduleDataExportKey(request.data_export.id)}`}>
              <AlertDescription className="space-y-2">
                <p>{tr("modules-data-request", { requester: moduleLabel(request.requesting_module), provider: moduleLabel(request.data_export.id.providing_module), data: moduleDataDescription(request.data_export, language) })}</p>
                {scope.kind === "profile" ? <>
                  <p>{tr(request.granted ? "modules-data-granted" : "modules-data-pending", { profile: scope.profile_name })}</p>
                  {!selected.includes(request.data_export.id.providing_module) && <p>{tr("modules-data-provider-required", { provider: moduleLabel(request.data_export.id.providing_module) })}</p>}
                  <Button variant={request.granted ? "outline" : "default"} className="max-sm:h-auto max-sm:whitespace-normal"
                    disabled={saving || modules.loading || !!modules.error || (!request.granted && !selected.includes(request.data_export.id.providing_module))}
                    onClick={() => void save(request)}>
                    {tr(request.granted ? dirty ? "modules-data-save-revoke" : "modules-data-revoke" : dirty ? "modules-data-save-allow" : "modules-data-allow")}
                  </Button>
                </> : <Hint id="modules-data-defaults-hint" />}
              </AlertDescription>
            </Alert>
          ))}
        </div>
        {configuration.available_modules.length === 0 && <p className={uiText.help}>{tr("modules-none-available")}</p>}
        <div className="flex items-center gap-2 max-sm:flex-wrap">
          <Button disabled={!dirty || saving || modules.loading || !!modules.error} onClick={() => void save()}>
            <PendingLabel pending={saving} label={tr("modules-save")} pendingLabel={tr("msg-working")} />
          </Button>
          <Hint id="modules-save-hint" />
          <RefreshButton loading={saving || modules.loading} onRefresh={async () => { if (!await confirmDiscardUnsavedChanges(dirty)) return; setError(""); setSaved(false); modules.refresh(); }} />
        </div>
      </>}
      {!configuration && modules.error && <RefreshButton loading={modules.loading} onRefresh={modules.refresh} />}
      <div className="min-h-14" aria-live="polite">
        {modules.loading && <p className={uiText.help}>{tr("msg-loading")}</p>}
        {(error || modules.error) && <ErrorAlert descriptionClassName="whitespace-pre-wrap">{error || modules.error}</ErrorAlert>}
        {saved && !modules.loading && !error && !modules.error && <FeedbackAlert tone="success">{tr("modules-saved")}</FeedbackAlert>}
      </div>
    </CardContent>
  </Card>;
}
