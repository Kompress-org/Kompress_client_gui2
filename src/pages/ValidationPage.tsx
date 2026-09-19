import { CatalogFeature, supportsCatalogFeature } from "@/lib/protocolEnums";
import { translate as tr, translateError } from "@/i18n";
import { useEffect, useState } from "react";
import { api } from "@/api/tauri";
import { useWorkspace } from "@/stores/app";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TabsContent } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { uiText } from "@/lib/uiText";
import { SectionSwitcher } from "@/components/layout/SectionSwitcher";

export default function ValidationPage() {
  const ws = useWorkspace();
  type ValidationTab = "field" | "rule" | "set";
  const [tab, setTab] = useState<ValidationTab>("field");
  const [tables, setTables] = useState<string[]>([]);
  const [rules, setRuleOptions] = useState<string[]>([]);
  const [sets, setSets] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState(ws.selectedTable ? `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}` : "");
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

  useEffect(() => { loadBuilder(); }, []);

  useEffect(() => {
    if (ws.selectedTable) {
      const cur = `${ws.selectedProfileForTable || ws.selectedProfile}.${ws.selectedTable}`;
      if (cur.includes(".") && tables.includes(cur) && cur !== selectedTable) setSelectedTable(cur);
    }
  }, [ws.selectedTable, ws.selectedProfileForTable, ws.selectedProfile, tables, selectedTable]);

  async function loadBuilder() {
    setBusy(true);
    try {
      const tree: any = await api.getProfileTree();
      // Real lists via validation service — profile-scoped; empty profile lists global
      let ruleNames: string[] = [];
      let setNames: string[] = [""];
      try {
        const r: any = await api.listValidationRules("");
        ruleNames = (r.rules ?? r ?? []).map((x: any) => x.name ?? x.rule?.name ?? x).filter(Boolean).sort();
      } catch {}
      try {
        const s: any = await api.listValidationSets("");
        setNames = ["", ...((s.sets ?? s ?? []) as any[]).map((x: any) => x.name ?? x.set?.name ?? x).filter(Boolean).sort()];
      } catch {}
      const tableList: string[] = [];
      for (const p of (tree.profiles ?? [])) {
        const details: any = await api.getProfileDetails(p.name);
        for (const t of (details.tables ?? [])) {
          if (supportsCatalogFeature(t, CatalogFeature.Validation)) tableList.push(`${t.profile_name || p.name}.${t.name}`);
        }
      }
      tableList.sort();
      setTables(Array.from(new Set(tableList)));
      setSelectedTable((current) => tableList.includes(current) ? current : tableList[0] || "");
      setRuleOptions(ruleNames);
      setSets(setNames);
    } catch (e: any) { setError(translateError(e)); } finally { setBusy(false); }
  }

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
    if (!tables.includes(sel)) return;
    const dot = sel.indexOf(".");
    if (dot === -1) { setError(tr("msg-choose-a-table")); return; }
    const profile = sel.slice(0, dot);
    const table = sel.slice(dot + 1);
    const key = dataKey.trim();
    if (!key) { setError(tr("msg-enter-a-column")); return; }
    setBusy(true); setError(""); setOk("");
    try {
      if (applySetName.trim()) {
        const res: any = await api.applySet({ profile_name: profile, table_name: table, data_key: key, set_name: applySetName.trim() });
        if (res.success) setOk(tr("ui-validation-saved"));
        else setError(res.message ? translateError(res.message) : tr("ui-the-validation-was-refused"));
      } else {
        const validation = buildValidationPayload();
        const res: any = await api.updateFieldValidation(profile, table, key, validation);
        if (res.success) setOk(tr("ui-validation-saved"));
        else setError(res.message ? translateError(res.message) : tr("ui-the-validation-was-refused"));
      }
    } catch (e: any) { setError(translateError(e)); } finally { setBusy(false); }
  }

  async function saveRule() {
    const name = ruleName.trim();
    if (!name) { setError(tr("msg-enter-a-rule-name")); return; }
    let validation: any;
    try { validation = buildValidationPayload(); validation.data_key = ""; } catch (e: any) { setError(translateError(e)); return; }
    setBusy(true); setError(""); setOk("");
    try {
      const res: any = await api.upsertRule({ profile_name: "", rule: { name, description: description.trim() || undefined, validation } });
      if (res.success) { setOk(tr("ui-reusable-rule-saved")); loadBuilder(); }
      else setError(res.message ? translateError(res.message) : tr("ui-save-failed"));
    } catch (e: any) { setError(translateError(e)); } finally { setBusy(false); }
  }

  async function saveSet() {
    const name = setName.trim();
    const ruleNames = setRules.split(",").map((s) => s.trim()).filter(Boolean);
    if (!name || ruleNames.length === 0) { setError(tr("msg-enter-a-set-name-and-at-least-one-reusable-rule")); return; }
    setBusy(true); setError(""); setOk("");
    try {
      const res: any = await api.upsertSet({
        profile_name: "",
        set: {
          name,
          description: setDescription.trim() || undefined,
          rule_items: ruleNames.map((ruleName, position) => ({ position, name: ruleName, source: { globalRuleName: ruleName } })),
        },
      });
      if (res.success) { setOk(tr("ui-validation-set-saved")); loadBuilder(); }
      else setError(res.message ? translateError(res.message) : tr("ui-save-failed"));
    } catch (e: any) { setError(translateError(e)); } finally { setBusy(false); }
  }

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
      <Alert>
        <AlertDescription>
          {tr("gui-field-validations-reusable-rules-and-sets-choose-a-tabl")}
          <code>{tr("gui-profile-table")}</code>
          .
        </AlertDescription>
      </Alert>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {ok && (
        <Alert>
          <AlertDescription>{ok}</AlertDescription>
        </Alert>
      )}

      <SectionSwitcher
        value={tab}
        onSwitch={setTab}
        label={tr("nav-validations")}
        sections={[
          { value: "field", label: tr("gui-field-validation"), className: "min-w-0 flex-1 whitespace-normal sm:flex-none" },
          { value: "rule", label: tr("gui-reusable-rule"), className: "min-w-0 flex-1 whitespace-normal sm:flex-none" },
          { value: "set", label: tr("gui-validation-set"), className: "min-w-0 flex-1 whitespace-normal sm:flex-none" },
        ]}
      >

        <TabsContent value="field" className="space-y-4">
          <Card>
            <CardContent className="pt-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Select value={selectedTable} onValueChange={setSelectedTable}>
                  <SelectTrigger className="w-full min-w-0 flex-1 sm:min-w-60">
                    <SelectValue placeholder={tr("gui-profile-table")} />
                  </SelectTrigger>
                  <SelectContent>
                    {tables.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={dataKey}
                  onChange={(e) => setDataKey(e.target.value)}
                  placeholder={tr("td-column-label")}
                  className="w-full min-w-0 flex-1 sm:min-w-40"
                />
                <Select value={applySetName} onValueChange={setApplySetName}>
                  <SelectTrigger className="w-full min-w-0 flex-1 sm:min-w-52">
                    <SelectValue placeholder={tr("gui-apply-set-optional")} />
                  </SelectTrigger>
                  <SelectContent>
                    {sets.map((s) => (
                      <SelectItem key={s || "__none__"} value={s}>{s || tr("msg-no-set")}</SelectItem>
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
    </div>
  );
}

function ValidationFields(props: any) {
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
      <p className={uiText.hint}>
        {tr("gui-position-rules-0-3-alphabetic-4-5-one-of-6-regex-0-9")}
      </p>
      <Textarea
        value={props.patternRules}
        onChange={(e) => props.setPatternRules(e.target.value)}
        placeholder={tr("msg-0-3-alphabetic-4-5-one-of")}
        className="min-h-[130px] font-mono text-xs"
      />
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
