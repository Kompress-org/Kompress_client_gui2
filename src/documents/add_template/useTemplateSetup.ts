import { useEffect, useMemo, useState } from "react";
import { canManage, STRUCT_TABLE } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import type { IssueClosure } from "@/documents/api";
import { translateError } from "@/i18n";
import { useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { readContract, readProfile, templateState, type TemplateForm } from "./saveTemplate";

type Loaded<T> = { key: string; value?: T; error?: string };

/** What a template reads in a profile, and what the person set for it in Advanced. */
export function useTemplateSetup({ format, source, profile, name, layout, template }: Pick<TemplateForm, "format" | "source" | "profile" | "name" | "layout" | "template">) {
  const session = useWorkspaceSession();
  const permissions = useAuth(auth => auth.permissions);
  const creator = !canManage(permissions, STRUCT_TABLE);
  const [place, setPlace] = useState(!!template?.profileLocal);
  // Without the right to manage tables a template can only stay in the profile.
  const local = creator || (place && profile !== "global");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [closure, setClosure] = useState<IssueClosure | null>();
  const [attempt, setAttempt] = useState(0);
  const [contract, setContract] = useState<Loaded<Awaited<ReturnType<typeof readContract>>>>();
  const [known, setKnown] = useState<Loaded<Awaited<ReturnType<typeof readProfile>>>>();
  const placeKey = JSON.stringify([profile, local, format]);

  useEffect(() => {
    if (!source.trim()) return setContract(undefined);
    let current = true;
    const timer = setTimeout(() => void readContract(format, source)
      .then(value => ({ value }), cause => ({ error: translateError(cause) }))
      .then(result => { if (current) setContract({ key: source, ...result }); }), 120);
    return () => { current = false; clearTimeout(timer); };
  }, [format, source]);

  useEffect(() => {
    if (!session || !profile) return;
    let current = true;
    void readProfile({ format, profile, local }, session, permissions, attempt > 0)
      .then(value => ({ value }), cause => ({ error: translateError(cause) }))
      .then(result => { if (current && session.isCurrent()) setKnown({ key: placeKey, ...result }); });
    return () => { current = false; };
  }, [session, permissions, placeKey, attempt]);

  const here = known?.key === placeKey ? known : undefined;
  const form: TemplateForm = { format, source, profile, name: name.trim(), local, choices, closure, layout, template };
  const state = useMemo(() => contract?.value && here?.value ? templateState(form, contract.value, here.value) : undefined,
    [contract, here, profile, form.name, choices, closure]);
  return {
    form, state,
    error: contract?.error || here?.error || "",
    failed: !!here?.error,
    ready: contract?.key === source && !!state?.ready,
    // The last tables stay for the editor while the ones of another place load.
    tables: known?.value?.tables,
    fields: contract?.key === source ? contract.value?.fields : undefined,
    seen: { active: state?.active?.templateRevisionId, published: state?.published?.templateRevisionId },
    // Only a new template can choose. A saved one keeps its place.
    canPlace: !creator && !template && !!profile && profile !== "global",
    edited: Object.keys(choices).length > 0 || closure !== undefined || place !== !!template?.profileLocal,
    setPlace: (next: boolean) => { setPlace(next); setChoices({}); setClosure(undefined); },
    choose: (key: string, value: string) => setChoices(current => ({ ...current, [key]: value })),
    setClosure,
    reset: () => { setChoices({}); setClosure(undefined); },
    retry: () => setAttempt(current => current + 1),
  };
}

export type TemplateSetup = ReturnType<typeof useTemplateSetup>;
