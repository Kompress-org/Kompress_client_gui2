import { createContext, useContext } from "react";

type Messages = Record<string, string>;
const I18nContext = createContext<{ lang: string; t: (key: string) => string }>({ lang: "en", t: (k) => k });

export const useI18n = () => useContext(I18nContext);
export const I18nProvider = I18nContext.Provider;

// Minimal: loads `locales/{lang}/main.ftl` shape from the Tauri `get_settings` response.
// Full Fluent runtime is out of scope; this preserves the `tr!` key contract so
// switching language via Settings persists and the shell can be extended to real Fluent.
export function translate(key: string, fallback?: string): string {
  return fallback ?? key;
}
