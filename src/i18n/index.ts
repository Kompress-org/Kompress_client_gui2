import { FluentBundle, FluentResource, type FluentVariable } from "@fluent/bundle";
import { useCallback, useSyncExternalStore } from "react";
import enSource from "./locales/en/main.ftl?raw";
import skSource from "./locales/sk/main.ftl?raw";
import csSource from "./locales/cs/main.ftl?raw";

export type Language = "en" | "sk" | "cs";
export type TranslationArgs = Record<string, FluentVariable>;

const sources: Record<Language, string> = { en: enSource, sk: skSource, cs: csSource };
const bundles = Object.fromEntries(
  Object.entries(sources).map(([language, source]) => {
    const bundle = new FluentBundle(language, { useIsolating: false });
    const errors = bundle.addResource(new FluentResource(source));
    if (errors.length > 0) console.error(`Invalid ${language} Fluent catalogue`, errors);
    return [language, bundle];
  }),
) as Record<Language, FluentBundle>;

let current: Language = "en";
const listeners = new Set<() => void>();

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "sk" || value === "cs";
}

export function setLanguage(language: unknown) {
  const next = isLanguage(language) ? language : "en";
  document.documentElement.lang = next;
  try { localStorage.setItem("app:language", next); } catch {}
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

export function getLanguage() {
  return current;
}

export function initializeLanguage(language: unknown) {
  current = isLanguage(language) ? language : "en";
  document.documentElement.lang = current;
}

export function translate(key: string, args?: TranslationArgs): string {
  const message = bundles[current].getMessage(key) ?? bundles.en.getMessage(key);
  if (!message?.value) return `⟪${key}⟫`;
  const errors: Error[] = [];
  const value = (bundles[current].getMessage(key)?.value ? bundles[current] : bundles.en)
    .formatPattern(message.value, args, errors);
  if (errors.length > 0) console.error(`Could not format Fluent message "${key}"`, errors);
  return value;
}

export function hasTranslation(key: string): boolean {
  return bundles[current].hasMessage(key) || bundles.en.hasMessage(key);
}

function errorRecord(error: unknown): Record<string, unknown> | null {
  return error !== null && typeof error === "object" ? error as Record<string, unknown> : null;
}

/** Formats structured backend errors in the UI's active language. */
export function translateError(error: unknown): string {
  const value = errorRecord(error);
  const explicitKey = value?.i18n_key ?? value?.translation_key ?? value?.message_key;
  const args = errorRecord(value?.args) as TranslationArgs | null;
  if (typeof explicitKey === "string" && hasTranslation(explicitKey)) {
    return translate(explicitKey, args ?? undefined);
  }

  if (typeof value?.code === "string") {
    const normalized = value.code.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const codeKey = `error-${normalized}`;
    if (normalized && hasTranslation(codeKey)) return translate(codeKey, args ?? undefined);
  }

  if (typeof value?.message === "string" && value.message.trim()) return value.message;
  if (typeof error === "string" && error.trim()) return error;
  if (error instanceof Error && error.message.trim()) return error.message;
  return translate("error-unknown");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTranslation() {
  const language = useSyncExternalStore(subscribe, getLanguage, getLanguage);
  const t = useCallback((key: string, args?: TranslationArgs) => translate(key, args), [language]);
  return { language, t };
}
