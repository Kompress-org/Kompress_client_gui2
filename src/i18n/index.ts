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

const rawErrorKeys: Record<string, string> = {
  "not connected": "error-not-connected",
  "not connected: run login first": "error-not-connected",
  "not authenticated": "error-not-authenticated",
  "Passwords do not match": "msg-passwords-do-not-match",
  "Password must be at least 8 characters": "msg-password-must-be-at-least-8-characters",
  "Record ID must be greater than zero": "error-record-id-positive",
  "Record position must be greater than zero": "error-record-position-positive",
  "Navigation lookup returned no record ID": "error-navigation-no-record-id",
  "Navigation lookup returned an invalid response": "error-navigation-invalid-response",
  "data must be object": "error-data-object-required",
  "CSV path is required": "error-csv-path-required",
  "CSV file is empty": "error-csv-empty",
  "CSV is missing table/column header after profile header": "error-csv-missing-header",
  "CSV is missing table/column header after profile": "error-csv-missing-header",
  "CSV header does not match any profile/table. Select a profile/table before importing or include a profile header row.": "error-csv-header-no-match",
  "profile and table are required for export preview": "error-export-preview-target-required",
  "profile and table are required for export": "error-export-target-required",
  "profile is required": "error-profile-required",
  "Filename is required": "error-filename-required",
  "Filename must not contain a path": "error-filename-path",
  "A username is required": "error-username-required",
  "No role selected": "error-role-required",
  "table not found": "error-table-not-found",
  "invalid journal id": "error-journal-id-invalid",
  "Settings patch must be an object.": "error-settings-object-required",
  "no config directory": "error-config-directory-unavailable",
  "Record navigation mode is unavailable": "error-navigation-mode-unavailable",
  "Select a table first": "error-select-table-first",
  "Navigation mode must be inherit, id, or position": "error-navigation-mode-override",
  "Navigation mode must be id or position": "error-navigation-mode-default",
  "Invalid config setting 'connection.grpc_endpoint': endpoint cannot be empty.": "error-endpoint-empty",
  "Invalid config setting 'connection.grpc_endpoint': expected an HTTP or HTTPS endpoint.": "error-endpoint-http",
  "Invalid config setting 'colors.theme': theme cannot be empty.": "error-theme-empty",
};

function translateRawError(message: string): string | null {
  const key = rawErrorKeys[message];
  if (key) return translate(key);
  const recordId = /^Invalid record ID: (.+)$/.exec(message);
  if (recordId) return translate("error-record-id-invalid", { value: recordId[1] });
  const position = /^Invalid record position: (.+)$/.exec(message);
  if (position) return translate("error-record-position-invalid", { value: position[1] });
  const mode = /^Unknown record navigation mode: (.+)$/.exec(message);
  if (mode) return translate("error-navigation-mode-unknown", { value: mode[1] });
  return null;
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

  const raw = typeof value?.message === "string" ? value.message : typeof error === "string" ? error : error instanceof Error ? error.message : "";
  if (raw.trim()) return translateRawError(raw.trim()) ?? raw;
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
