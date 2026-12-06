import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const labels = new Map<string, Promise<string>>();

function accountLabel(value: string): Promise<string> {
  if (!labels.has(value)) labels.set(value, invoke<string>("account_number_display", { value }));
  return labels.get(value)!;
}

export function useAccountLabels(values: string[]) {
  const [display, setDisplay] = useState<Record<string, string>>({});
  const key = JSON.stringify([...new Set(values)]);
  useEffect(() => {
    let active = true;
    const numbers: string[] = JSON.parse(key);
    Promise.all(numbers.map(async (value) => [value, await accountLabel(value).catch(() => "—")] as const))
      .then((pairs) => { if (active) setDisplay(Object.fromEntries(pairs)); }).catch(() => {});
    return () => { active = false; };
  }, [key]);
  return (value: string) => display[value] ?? "…";
}

export function AccountNumber({ value }: { value: string }) {
  const [label, setLabel] = useState({ value: "", text: "" });
  useEffect(() => {
    let active = true;
    accountLabel(value).then((text) => { if (active) setLabel({ value, text }); }).catch(() => { if (active) setLabel({ value, text: "—" }); });
    return () => { active = false; };
  }, [value]);
  return <>{label.value === value ? label.text : "…"}</>;
}
