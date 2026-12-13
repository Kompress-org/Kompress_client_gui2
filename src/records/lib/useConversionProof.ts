import { useEffect, useRef, useState } from "react";
import { exchangeRatesApi } from "@/modules/exchange_rates/api";
import {
  conversionGroupForField,
  normalizeConversionEvidence,
  type ConversionEvidenceInfo,
} from "@/records/lib/linkedRowInfo";
import type { FormStateShape } from "@/records/lib/state";

/** Lazily loads and caches the saved FX conversion proof for the active field. */
export function useConversionProof(args: {
  session: unknown;
  enabled: boolean;
  profile: string;
  table: string;
  form: Pick<FormStateShape, "id" | "fields" | "values"> | null;
  active: number;
}): { evidence: ConversionEvidenceInfo | null; loading: boolean } {
  const { session, enabled, profile, table, form, active } = args;
  const cache = useRef(new Map<string, ConversionEvidenceInfo | null>());
  useEffect(() => { cache.current.clear(); }, [session]);

  const [state, setState] = useState<{ key: string; evidence: ConversionEvidenceInfo | null; loading: boolean } | null>(null);
  const group = enabled && form?.id ? conversionGroupForField(form.fields, active) : null;
  const column = group ? group.convertedKey ?? group.amountKey : "";
  const proofIndex = group?.proofKey && form ? form.fields.findIndex((field) => field.dataKey === group.proofKey) : -1;
  const proofId = proofIndex >= 0 && form ? (form.values[proofIndex] ?? "").trim() : "";
  const requestKey = group && proofId && form ? JSON.stringify([profile, table, form.id, column, proofId]) : "";

  useEffect(() => {
    if (!requestKey) return;
    const [profileName, tableName, recordId, columnName, evidenceId] = JSON.parse(requestKey) as string[];
    const cached = cache.current.get(requestKey);
    if (cached !== undefined) {
      setState({ key: requestKey, evidence: cached, loading: false });
      return;
    }
    let cancelled = false;
    setState({ key: requestKey, evidence: null, loading: true });
    exchangeRatesApi.listEvidence({ profile_name: profileName, table_name: tableName, record_id: recordId, column_name: columnName, limit: 20 })
      .then((response: any) => {
        const items: unknown[] = response?.evidence ?? [];
        const evidence = items.map(normalizeConversionEvidence).find((item) => item?.evidenceId === evidenceId) ?? null;
        cache.current.set(requestKey, evidence);
        if (!cancelled) setState({ key: requestKey, evidence, loading: false });
      })
      .catch(() => {
        if (!cancelled) setState({ key: requestKey, evidence: null, loading: false });
      });
    return () => { cancelled = true; };
  }, [requestKey]);

  if (!state || state.key !== requestKey) return { evidence: null, loading: false };
  return { evidence: state.evidence, loading: state.loading };
}
