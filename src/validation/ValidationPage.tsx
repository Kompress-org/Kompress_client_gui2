import { PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { CatalogFeature, supportsCatalogFeature } from "@/shared/utils/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { validationApi } from "@/validation/api";
import { allowFieldChange } from "./fieldChange";
import { useConfirm } from "@/shared/layout/ConfirmDialogProvider";
import type { FieldValidation } from "@/records/lib/validation";
import { tablesApi } from "@/tables/api";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { useWorkspace } from "@/workspace/store";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Hint } from "@/shared/ui/hint";
import { TabsContent } from "@/shared/ui/tabs";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Checkbox } from "@/shared/ui/checkbox";
import { Textarea } from "@/shared/ui/textarea";
import { uiText } from "@/shared/utils/uiText";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";

export default function ValidationPage() {
  const ws = useWorkspace();
  const session = useWorkspaceSession();
  const confirm = useConfirm();
  type ValidationTab = "field" | "rule" | "set";
  const [tab, setTab] = useState<ValidationTab>("field");
  const [builder, setBuilder] = useState<{ session: typeof session; tables: string[]; rules: string[]; sets: string[] }>();
  const { tables, rules, sets } = builder && builder.session === session
    ? builder
    : { tables: [] as string[], rules: [] as string[], sets: [] as string[] };
  const selectedTable = ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "";
  const [dataKey, setDataKey] = useState("");
  const [applySetName, setApplySetName] = useState("");
  const [ruleName, setRuleName] = useState("");
  const [description, setRuleDescription] = useState("");
  const [setName, setSetName] = useState("");
  const [setDescription, setSetDescription] = useState("");
  const [setRules, setSetRules] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [warnAt, setWarnAt] = useState("");
  const [countMode, setCountMode] = useState("chars");
  const [allowedValues, setAllowedValues] = useState("");
  const [maskPattern, setMaskPattern] = useState("");
  const [maskInputChar, setMaskInputChar] = useState("#");
  const [maskTemplateChar, setMaskTemplateChar] = useState("");
  const [patternRules, setPatternRules] = useState("");
  const [patternDescription, setPatternDescription] = useState("");
  const [required, setRequired] = useState(false);
  const [allowEmpty, setAllowEmpty] = useState(false);
  const [caseInsensitive, setCaseInsensitive] = useState(false);
  const [externalValidation, setExternalValidation] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const builderLoad = useRef<{ session: typeof session; request: number } | null>(null);
  const fieldSaving = useRef(false);
  const field = JSON.stringify([dataKey, applySetName]);
  const rule = JSON.stringify([ruleName, description]);
  const set = JSON.stringify([setName, setDescription, setRules]);
  const values = JSON.stringify([minimum, maximum, warnAt, countMode, allowedValues, maskPattern, maskInputChar,
    maskTemplateChar, patternRules, patternDescription, required, allowEmpty, caseInsensitive, externalValidation, locked]);
  const [saved, setSaved] = useState({ field, rule, set, values });
  const dirty = saved.field !== field || saved.rule !== rule || saved.set !== set || saved.values !== values;
  const selection = JSON.stringify([tab, selectedTable, field, values]);
  const latestSelection = useRef(selection);
  latestSelection.current = selection;

  const loadBuilder = useCallback(async () => {
    const load = builderLoad.current;
    if (!session?.isCurrent() || !load || load.session !== session) return;
    const request = ++load.request;
    const isCurrent = () => builderLoad.current === load && load.request === request && session.isCurrent();
    setBusy(true);
    try {
      // Real lists via validation service — profile-scoped; empty profile lists global
      const [tree, ruleNames, setNames] = await Promise.all([
        session.profileTree.fetch(),
        validationApi.listValidationRules("").then((r) => (r.rules ?? r ?? []).map((x: any) => x.name ?? x.rule?.name ?? x).filter(Boolean).sort()).catch(() => []),
        validationApi.listValidationSets("").then((s) => ["", ...((s.sets ?? s ?? []) as any[]).map((x: any) => x.name ?? x.set?.name ?? x).filter(Boolean).sort()]).catch(() => [""]),
      ]);
      if (!isCurrent()) return;
      const tableLists = await Promise.all((tree.profiles ?? []).map(async (p) => {
        const details = await session.profileDetails(p.name).fetch();
        const tables: { name: string; profile_name?: string; catalog_features?: number[] }[] = details.tables ?? [];
        return tables.filter((table) => supportsCatalogFeature(table, CatalogFeature.Validation)).map((table) => `${table.profile_name || p.name}.${table.name}`);
      }));
      if (isCurrent()) setBuilder({ session, tables: Array.from(new Set(tableLists.flat())).sort(), rules: ruleNames, sets: setNames });
    } catch (e: any) { if (isCurrent()) setError(translateError(e)); } finally { if (isCurrent()) setBusy(false); }
  }, [session]);

  useEffect(() => {
    setError(""); setOk("");
    if (!session) { setBusy(false); return; }
    builderLoad.current = { session, request: 0 };
    void loadBuilder();
    return () => { builderLoad.current = null; };
  }, [session, loadBuilder]);

  const builderIsActive = () => session?.isCurrent() && builderLoad.current?.session === session;

  function buildValidationPayload() {
    const num = (v: string, label: string) => {
      const t = v.trim(); if (!t) return undefined;
      const n = Number(t); if (!Number.isInteger(n) || n < 0) throw new Error(tr("dynamic-label-must-be-a-non-negative-integer", { label: label }));
      return n;
    };
    const min = num(minimum, tr("validation-minimum")) ?? 0;
    const max = num(maximum, tr("validation-maximum")) ?? 0;
    if (max > 0 && min > max) throw new Error(tr("msg-minimum-cannot-exceed-maximum"));
    const warn = num(warnAt, tr("validation-warning-threshold"));
    const limits = (min > 0 || max > 0 || warn != null) ? {
      min, max, warn_at: warn,
      count_mode: countMode === "bytes" ? 2 : countMode === "display-width" ? 3 : 1,
    } : undefined;

    const allowed = allowedValues.split(",").map((s) => s.trim()).filter(Boolean);
    const allowed_values = allowed.length ? { values: allowed, allow_empty: allowEmpty, case_insensitive: caseInsensitive } : undefined;

    const mask = maskPattern.trim() ? {
      pattern: maskPattern.trim(),
      input_char: maskInputChar.trim(),
      template_char: maskTemplateChar.trim() || undefined,
    } : undefined;
    if (mask && mask.input_char.length !== 1) throw new Error(tr("msg-a-display-mask-needs-exactly-one-input-character"));

    let pattern: any = undefined;
    if (patternRules.trim()) {
      const rules = patternRules.split("\n").map((s) => s.trim()).filter(Boolean).map((line, idx) => {
        const sep = line.indexOf("|"); if (sep === -1) throw new Error(tr("dynamic-pattern-line-value1-needs-position-constraint", { value1: idx + 1 }));
        const posRaw = line.slice(0, sep).trim();
        const consRaw = line.slice(sep + 1).trim();
        // position
        let position: any;
        if (posRaw.endsWith("+")) position = { kind: 3, start: Number(posRaw.slice(0, -1)) };
        else if (posRaw.includes(",")) position = { kind: 4, positions: posRaw.split(",").map((x) => Number(x.trim())) };
        else if (posRaw.includes("-")) { const [a, b] = posRaw.split("-").map((x) => Number(x.trim())); if (a > b) throw new Error(tr("msg-a-pattern-range-cannot-end-before-it-starts")); position = { kind: 2, start: a, end: b }; }
        else position = { kind: 1, single: Number(posRaw) };
        // constraint
        const low = consRaw.toLowerCase();
        let constraint: any;
        if (low === "alphabetic") constraint = { kind: 1 };
        else if (low === "numeric") constraint = { kind: 2 };
        else if (low === "alphanumeric") constraint = { kind: 3 };
        else if (low.startsWith("exact=")) constraint = { kind: 4, exact: consRaw.slice(6) };
        else if (low.startsWith("one-of=")) constraint = { kind: 5, one_of: consRaw.slice(7).split(",").map((s) => s.trim()).filter(Boolean) };
        else if (low.startsWith("regex=")) constraint = { kind: 6, regex: consRaw.slice(6) };
        else throw new Error(tr("dynamic-invalid-pattern-constraint-consraw", { consRaw: consRaw }));
        return { position, constraint };
      });
      pattern = { rules, description: patternDescription.trim() || undefined };
    }

    return {
      data_key: dataKey.trim(),
      limits,
      pattern,
      allowed_values,
      external_validation_enabled: externalValidation,
      mask,
      required,
      locked,
    };
  }

  async function saveField() {
    const sel = selectedTable.trim();
    if (!session || busy || fieldSaving.current || !builderIsActive() || !tables.includes(sel)) return;
    const dot = sel.indexOf(".");
    if (dot === -1) { setError(tr("msg-choose-a-table")); return; }
    const profile = sel.slice(0, dot);
    const table = sel.slice(dot + 1);
    const key = dataKey.trim();
    if (!key) { setError(tr("msg-enter-a-column")); return; }
    const current = () => {
      const active = useWorkspace.getState();
      return !!builderIsActive() && latestSelection.current === selection && active.schemaRevision === ws.schemaRevision
        && active.selectedTable === table && active.selectedProfile === ws.selectedProfile
        && (active.selectedProfileForTable || active.selectedProfile) === profile;
    };
    fieldSaving.current = true;
    setBusy(true); setError(""); setOk("");
    try {
      const setName = applySetName.trim();
      const validation = setName ? null : buildValidationPayload();
      const metadataProfile = profile === "global" ? ws.selectedProfile || profile : profile;
      const [structure, details] = await Promise.all([
        tablesApi.getTableStructure(metadataProfile, table),
        session.profileDetails(metadataProfile).fetch({ force: true }),
      ]);
      if (!current()) return;
      const column = structure.columns?.find((candidate: { name: string }) => candidate.name === key);
      if (!column || column.child_reference) throw new Error(tr("msg-choose-a-target-column"));
      const detail = details.tables?.find((candidate) => candidate.name === table) as
        | { has_data?: boolean; hasData?: boolean; catalog_features?: number[] } | undefined;
      if (!detail || !supportsCatalogFeature(detail, CatalogFeature.Validation)) throw new Error(tr("msg-choose-a-table"));
      const hasData = detail.has_data ?? detail.hasData ?? (await session.recordCount(profile, table).fetch({ force: true })) > 0;
      const action = tr(setName ? "msg-apply-set" : "msg-save-validation");
      if (!await allowFieldChange({
        hasData, validation, current,
        saved: async () => {
          const result = await validationApi.getTableValidation(profile, table);
          return (result.fields ?? result.validations).find((item: FieldValidation) => item.data_key === key);
        },
        confirm: () => confirm({
          title: setName ? `${action} · ${setName}` : action,
          description: tr("validation-change-existing", { field: `${sel}.${key}` }),
          confirmLabel: action,
          tone: "warning",
        }),
      }) || !current()) return;
      const res = validation
        ? await validationApi.updateFieldValidation(profile, table, key, validation)
        : await validationApi.applySet({ profile_name: profile, table_name: table, data_key: key, set_name: setName });
      if (res.success && session.isCurrent()) useWorkspace.getState().bumpSchemaRevision();
      if (!builderIsActive()) return;
      if (res.success) {
        setSaved((previous) => ({ ...previous, field, values: validation ? values : previous.values }));
        setOk(tr("ui-validation-saved"));
      } else setError(res.message ? translateError(res.message) : tr("ui-the-validation-was-refused"));
    } catch (e: any) { if (current()) setError(translateError(e)); } finally {
      fieldSaving.current = false;
      if (builderIsActive()) setBusy(false);
    }
  }

  async function saveRule() {
    if (!builderIsActive()) return;
    const name = ruleName.trim();
    if (!name) { setError(tr("msg-enter-a-rule-name")); return; }
    let validation: any;
    try { validation = buildValidationPayload(); validation.data_key = ""; } catch (e: any) { setError(translateError(e)); return; }
    setBusy(true); setError(""); setOk("");
    try {
      const res: any = await validationApi.upsertRule({ profile_name: "", rule: { name, description: description.trim() || undefined, validation } });
      if (res.success && session?.isCurrent()) useWorkspace.getState().bumpSchemaRevision();
      if (!builderIsActive()) return;
      if (res.success) { setSaved((previous) => ({ ...previous, rule, values })); setOk(tr("ui-reusable-rule-saved")); await loadBuilder(); }
      else setError(res.message ? translateError(res.message) : tr("ui-save-failed"));
    } catch (e: any) { if (builderIsActive()) setError(translateError(e)); } finally { if (builderIsActive()) setBusy(false); }
  }

  async function saveSet() {
    if (!builderIsActive()) return;
    const name = setName.trim();
    const ruleNames = setRules.split(",").map((s) => s.trim()).filter(Boolean);
    if (!name || ruleNames.length === 0) { setError(tr("msg-enter-a-set-name-and-at-least-one-reusable-rule")); return; }
    setBusy(true); setError(""); setOk("");
    try {
      const res: any = await validationApi.upsertSet({
        profile_name: "",
        set: {
          name,
          description: setDescription.trim() || undefined,
          rule_items: ruleNames.map((ruleName, position) => ({ position, name: ruleName, source: { globalRuleName: ruleName } })),
        },
      });
      if (res.success && session?.isCurrent()) useWorkspace.getState().bumpSchemaRevision();
      if (!builderIsActive()) return;
      if (res.success) { setSaved((previous) => ({ ...previous, set })); setOk(tr("ui-validation-set-saved")); await loadBuilder(); }
      else setError(res.message ? translateError(res.message) : tr("ui-save-failed"));
    } catch (e: any) { if (builderIsActive()) setError(translateError(e)); } finally { if (builderIsActive()) setBusy(false); }
  }

  return (
    <PageLayout data-dirty={dirty || undefined}>
      <PageHeader title={tr("nav-validations")} />
      <FeedbackAlert tone="info">
          {tr("gui-field-validations-reusable-rules-and-sets-choose-a-tabl")}
          <code>{tr("gui-profile-table")}</code>
          .
        </FeedbackAlert>
      {error && (<ErrorAlert>{error}</ErrorAlert>
      )}
      {ok && (<FeedbackAlert tone="success">{ok}</FeedbackAlert>
      )}

      <SectionSwitcher
        value={tab}
        onSwitch={setTab}
        label={tr("nav-validations")}
        sections={[
          { value: "field", label: tr("gui-field-validation") },
          { value: "rule", label: tr("gui-reusable-rule") },
          { value: "set", label: tr("gui-validation-set") },
        ]}
      >

        <TabsContent value="field" className="space-y-4">
          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Input
                  value={dataKey}
                  onChange={(e) => setDataKey(e.target.value)}
                  placeholder={tr("td-column-label")}
                  className="w-full min-w-0 flex-1 sm:min-w-40"
                />
                <Select value={applySetName ? `set:${applySetName}` : "none"} onValueChange={value => setApplySetName(value === "none" ? "" : value.slice(4))}>
                  <SelectTrigger className="w-full min-w-0 flex-1 sm:min-w-52">
                    <SelectValue placeholder={tr("gui-apply-set-optional")} />
                  </SelectTrigger>
                  <SelectContent>
                    {sets.map((s) => (
                      <SelectItem key={s ? `set:${s}` : "none"} value={s ? `set:${s}` : "none"}>{s || tr("msg-no-set")}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {applySetName && (
                <p className="text-xs text-warning-text">
                  {tr("gui-saving-applies-the-selected-set-to-this-column-the-indi")}
                </p>
              )}
              {!applySetName && (
                <ValidationFields
                  minimum={minimum}
                  setMinimum={setMinimum}
                  maximum={maximum}
                  setMaximum={setMaximum}
                  warnAt={warnAt}
                  setWarnAt={setWarnAt}
                  countMode={countMode}
                  setCountMode={setCountMode}
                  allowedValues={allowedValues}
                  setAllowedValues={setAllowedValues}
                  maskPattern={maskPattern}
                  setMaskPattern={setMaskPattern}
                  maskInputChar={maskInputChar}
                  setMaskInputChar={setMaskInputChar}
                  maskTemplateChar={maskTemplateChar}
                  setMaskTemplateChar={setMaskTemplateChar}
                  patternRules={patternRules}
                  setPatternRules={setPatternRules}
                  patternDescription={patternDescription}
                  setPatternDescription={setPatternDescription}
                  required={required}
                  setRequired={setRequired}
                  allowEmpty={allowEmpty}
                  setAllowEmpty={setAllowEmpty}
                  caseInsensitive={caseInsensitive}
                  setCaseInsensitive={setCaseInsensitive}
                  externalValidation={externalValidation}
                  setExternalValidation={setExternalValidation}
                  locked={locked}
                  setLocked={setLocked}
                />
              )}
              <div className="flex flex-wrap justify-end">
                <Button disabled={busy || !tables.includes(selectedTable) || !dataKey.trim()} onClick={saveField}>
                  {busy ? tr("msg-saving") : applySetName ? tr("msg-apply-set") : tr("msg-save-validation")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rule" className="space-y-4">
          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Input
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder={tr("validation-rule-name")}
                  className="min-w-0 flex-1 basis-60"
                />
                <Input
                  value={description}
                  onChange={(e) => setRuleDescription(e.target.value)}
                  placeholder={tr("td-col-description")}
                  className="min-w-0 flex-1 basis-60"
                />
              </div>
              <ValidationFields
                minimum={minimum}
                setMinimum={setMinimum}
                maximum={maximum}
                setMaximum={setMaximum}
                warnAt={warnAt}
                setWarnAt={setWarnAt}
                countMode={countMode}
                setCountMode={setCountMode}
                allowedValues={allowedValues}
                setAllowedValues={setAllowedValues}
                maskPattern={maskPattern}
                setMaskPattern={setMaskPattern}
                maskInputChar={maskInputChar}
                setMaskInputChar={setMaskInputChar}
                maskTemplateChar={maskTemplateChar}
                setMaskTemplateChar={setMaskTemplateChar}
                patternRules={patternRules}
                setPatternRules={setPatternRules}
                patternDescription={patternDescription}
                setPatternDescription={setPatternDescription}
                required={required}
                setRequired={setRequired}
                allowEmpty={allowEmpty}
                setAllowEmpty={setAllowEmpty}
                caseInsensitive={caseInsensitive}
                setCaseInsensitive={setCaseInsensitive}
                externalValidation={externalValidation}
                setExternalValidation={setExternalValidation}
                locked={locked}
                setLocked={setLocked}
              />
              <div className="flex justify-end">
                <Button disabled={busy || !ruleName.trim()} onClick={saveRule}>
                  {busy ? tr("msg-saving") : tr("msg-save-reusable-rule")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="set" className="space-y-4">
          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Input
                  value={setName}
                  onChange={(e) => setSetName(e.target.value)}
                  placeholder={tr("validation-set-name")}
                  className="min-w-0 flex-1 basis-60"
                />
                <Input
                  value={setDescription}
                  onChange={(e) => setSetDescription(e.target.value)}
                  placeholder={tr("td-col-description")}
                  className="min-w-0 flex-1 basis-60"
                />
              </div>
              <Input
                value={setRules}
                onChange={(e) => setSetRules(e.target.value)}
                placeholder={tr("gui-reusable-rule-names-comma-separated-and-ordered")}
              />
              <p className={uiText.hint}>{tr("msg-available")}{rules.join(", ") || "—"}</p>
              <div className="flex justify-end">
                <Button disabled={busy || !setName.trim() || !setRules.trim()} onClick={saveSet}>
                  {busy ? tr("msg-saving") : tr("msg-save-set")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </SectionSwitcher>
    </PageLayout>
  );
}

function ValidationFields(props: any) {
  const patternRulesId = useId();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          value={props.minimum}
          onChange={(e) => props.setMinimum(e.target.value)}
          placeholder={tr("validation-min-length")}
          className="min-w-0 flex-1 basis-32"
        />
        <Input
          value={props.maximum}
          onChange={(e) => props.setMaximum(e.target.value)}
          placeholder={tr("validation-max-length")}
          className="min-w-0 flex-1 basis-32"
        />
        <Input
          value={props.warnAt}
          onChange={(e) => props.setWarnAt(e.target.value)}
          placeholder={tr("gui-warn-at")}
          className="min-w-0 flex-1 basis-28"
        />
        <Select value={props.countMode} onValueChange={props.setCountMode}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="chars">{tr("gui-chars")}</SelectItem>
            <SelectItem value="bytes">{tr("gui-bytes")}</SelectItem>
            <SelectItem value="display-width">{tr("gui-display-width")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Input
        value={props.allowedValues}
        onChange={(e) => props.setAllowedValues(e.target.value)}
        placeholder={tr("gui-allowed-values-comma-separated")}
      />
      <div className="flex flex-wrap gap-2">
        <Input
          value={props.maskPattern}
          onChange={(e) => props.setMaskPattern(e.target.value)}
          placeholder={tr("gui-display-mask-e-g")}
          className="min-w-0 flex-1 basis-60"
        />
        <Input
          value={props.maskInputChar}
          onChange={(e) => props.setMaskInputChar(e.target.value)}
          placeholder={tr("gui-input-char")}
          className="min-w-0 flex-1 basis-24 sm:max-w-28"
        />
        <Input
          value={props.maskTemplateChar}
          onChange={(e) => props.setMaskTemplateChar(e.target.value)}
          placeholder={tr("gui-template-char")}
          className="min-w-0 flex-1 basis-28 sm:max-w-36"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={patternRulesId} className="flex items-center gap-1.5">{tr("validation-position-rules")}<Hint id="gui-position-rules-0-3-alphabetic-4-5-one-of-6-regex-0-9" /></Label>
        <Textarea
          id={patternRulesId}
          value={props.patternRules}
          onChange={(e) => props.setPatternRules(e.target.value)}
          placeholder={tr("msg-0-3-alphabetic-4-5-one-of")}
          className="min-h-[130px] font-mono text-xs"
        />
      </div>
      <Input
        value={props.patternDescription}
        onChange={(e) => props.setPatternDescription(e.target.value)}
        placeholder={tr("validation-pattern-description")}
      />
      <div className="flex flex-wrap gap-4">
        <Label className="flex items-center gap-2 text-sm">
          <Checkbox checked={props.required} onCheckedChange={(v) => props.setRequired(!!v)} />
          {tr("td-required")}
        </Label>
        <Label className="flex items-center gap-2 text-sm">
          <Checkbox checked={props.allowEmpty} onCheckedChange={(v) => props.setAllowEmpty(!!v)} />
          {tr("validation-allow-empty")}
        </Label>
        <Label className="flex items-center gap-2 text-sm">
          <Checkbox checked={props.caseInsensitive} onCheckedChange={(v) => props.setCaseInsensitive(!!v)} />
          {tr("validation-case-insensitive")}
        </Label>
        <Label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={props.externalValidation}
            onCheckedChange={(v) => props.setExternalValidation(!!v)}
          />
          {tr("validation-external")}
        </Label>
        <Label className="flex items-center gap-2 text-sm">
          <Checkbox checked={props.locked} onCheckedChange={(v) => props.setLocked(!!v)} />
          {tr("gui-lock")}
        </Label>
      </div>
    </div>
  );
}
