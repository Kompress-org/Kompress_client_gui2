import { useEffect, useState } from "react";
import { translateError } from "@/i18n";
import { connectApi, type Connection } from "../api";

export function useConnections(profile: string) {
  const [result, setResult] = useState<{ profile: string; connections?: Connection[]; hasConnections?: boolean; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!profile) { setResult(undefined); return; }
    let active = true;
    void connectApi.list(profile).then(({ connections }) => {
      if (active) setResult({ profile, connections: connections.filter(item => !item.follow && !item.opening), hasConnections: connections.some(item => !item.opening) });
    }, cause => {
      if (active) setResult({ profile, error: translateError(cause) });
    });
    return () => { active = false; };
  }, [profile, attempt]);
  return {
    ...(result?.profile === profile ? result : {}),
    retry: () => { setResult(undefined); setAttempt(value => value + 1); },
  };
}
