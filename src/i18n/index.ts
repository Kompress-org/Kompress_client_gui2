import { serverMessages } from "./serverMessages.ts";
import { FluentBundle, FluentResource, type FluentVariable } from "@fluent/bundle";
import { useCallback, useSyncExternalStore } from "react";
import { formatLocalDateTime } from "@/shared/temporal/temporal";
import enSource from "./locales/en/main.ftl?raw";
import skSource from "./locales/sk/main.ftl?raw";
import csSource from "./locales/cs/main.ftl?raw";
import huSource from "./locales/hu/main.ftl?raw";
import messagesEn from "./locales/en/messages.ftl?raw";
import messagesSk from "./locales/sk/messages.ftl?raw";
import messagesCs from "./locales/cs/messages.ftl?raw";
import messagesHu from "./locales/hu/messages.ftl?raw";

import localValidationEn from "../modules/einvoicing/local_validation/locales/en.ftl?raw";
import localValidationSk from "../modules/einvoicing/local_validation/locales/sk.ftl?raw";
import localValidationCs from "../modules/einvoicing/local_validation/locales/cs.ftl?raw";
import localValidationHu from "../modules/einvoicing/local_validation/locales/hu.ftl?raw";
import connectSetupEn from "../modules/connect_tables/setup/locales/en.ftl?raw";
import connectSetupSk from "../modules/connect_tables/setup/locales/sk.ftl?raw";
import connectSetupCs from "../modules/connect_tables/setup/locales/cs.ftl?raw";
import connectSetupHu from "../modules/connect_tables/setup/locales/hu.ftl?raw";
import connectReviewEn from "../modules/connect_tables/review/locales/en.ftl?raw";
import connectReviewSk from "../modules/connect_tables/review/locales/sk.ftl?raw";
import connectReviewCs from "../modules/connect_tables/review/locales/cs.ftl?raw";
import connectReviewHu from "../modules/connect_tables/review/locales/hu.ftl?raw";
import postmanEn from "../modules/einvoicing/postman/locales/en.ftl?raw";
import postmanSk from "../modules/einvoicing/postman/locales/sk.ftl?raw";
import postmanCs from "../modules/einvoicing/postman/locales/cs.ftl?raw";
import postmanHu from "../modules/einvoicing/postman/locales/hu.ftl?raw";
import printedEn from "../modules/einvoicing/printed/locales/en.ftl?raw";
import outgoingEn from "../modules/einvoicing/outgoing/locales/en.ftl?raw";
import recordDocumentsEn from "../modules/einvoicing/record_documents/locales/en.ftl?raw";
import printedSk from "../modules/einvoicing/printed/locales/sk.ftl?raw";
import outgoingSk from "../modules/einvoicing/outgoing/locales/sk.ftl?raw";
import recordDocumentsSk from "../modules/einvoicing/record_documents/locales/sk.ftl?raw";
import printedCs from "../modules/einvoicing/printed/locales/cs.ftl?raw";
import outgoingCs from "../modules/einvoicing/outgoing/locales/cs.ftl?raw";
import recordDocumentsCs from "../modules/einvoicing/record_documents/locales/cs.ftl?raw";
import printedHu from "../modules/einvoicing/printed/locales/hu.ftl?raw";
import outgoingHu from "../modules/einvoicing/outgoing/locales/hu.ftl?raw";
import recordDocumentsHu from "../modules/einvoicing/record_documents/locales/hu.ftl?raw";
import answersEn from "../modules/einvoicing/answers/locales/en.ftl?raw";
import answersSk from "../modules/einvoicing/answers/locales/sk.ftl?raw";
import answersCs from "../modules/einvoicing/answers/locales/cs.ftl?raw";
import answersHu from "../modules/einvoicing/answers/locales/hu.ftl?raw";
import receivedEn from "../modules/einvoicing/received/locales/en.ftl?raw";
import receivedSk from "../modules/einvoicing/received/locales/sk.ftl?raw";
import receivedCs from "../modules/einvoicing/received/locales/cs.ftl?raw";
import receivedHu from "../modules/einvoicing/received/locales/hu.ftl?raw";
import receivedPageEn from "../modules/einvoicing/received/page/locales/en.ftl?raw";
import receivedPageSk from "../modules/einvoicing/received/page/locales/sk.ftl?raw";
import receivedPageCs from "../modules/einvoicing/received/page/locales/cs.ftl?raw";
import receivedPageHu from "../modules/einvoicing/received/page/locales/hu.ftl?raw";
import checklistEn from "../modules/einvoicing/received/checklist/locales/en.ftl?raw";
import checklistSk from "../modules/einvoicing/received/checklist/locales/sk.ftl?raw";
import checklistCs from "../modules/einvoicing/received/checklist/locales/cs.ftl?raw";
import checklistHu from "../modules/einvoicing/received/checklist/locales/hu.ftl?raw";
import salesEn from "../modules/sales/locales/en.ftl?raw";
import salesSk from "../modules/sales/locales/sk.ftl?raw";
import salesCs from "../modules/sales/locales/cs.ftl?raw";
import salesHu from "../modules/sales/locales/hu.ftl?raw";
import tableFinderEn from "../tables/finder/locales/en.ftl?raw";
import tableFinderSk from "../tables/finder/locales/sk.ftl?raw";
import tableFinderCs from "../tables/finder/locales/cs.ftl?raw";
import tableFinderHu from "../tables/finder/locales/hu.ftl?raw";
import serverEn from "../../../server/locales/en/main.ftl?raw";
import serverSk from "../../../server/locales/sk/main.ftl?raw";
import serverCs from "../../../server/locales/cs/main.ftl?raw";
import serverHu from "../../../server/locales/hu/main.ftl?raw";
import hintsEn from "../../../kompress-app/locales/en/hints.ftl?raw";
import hintsSk from "../../../kompress-app/locales/sk/hints.ftl?raw";
import hintsCs from "../../../kompress-app/locales/cs/hints.ftl?raw";
import hintsHu from "../../../kompress-app/locales/hu/hints.ftl?raw";
import appMessagesEn from "../../../kompress-app/locales/en/messages.ftl?raw";
import appMessagesSk from "../../../kompress-app/locales/sk/messages.ftl?raw";
import appMessagesCs from "../../../kompress-app/locales/cs/messages.ftl?raw";
import appMessagesHu from "../../../kompress-app/locales/hu/messages.ftl?raw";

export type Language = "en" | "sk" | "cs" | "hu";
export type TranslationArgs = Record<string, FluentVariable>;

const sources: Record<Language, string> = {
  en: enSource + "\n" + localValidationEn + "\n" + postmanEn + "\n" + printedEn + "\n" + outgoingEn + "\n" + recordDocumentsEn + "\n" + answersEn + "\n" + receivedEn + "\n" + receivedPageEn + "\n" + checklistEn + "\n" + connectSetupEn + "\n" + connectReviewEn + "\n" + salesEn + "\n" + tableFinderEn + "\n" + serverEn + "\n" + messagesEn + "\n" + hintsEn + "\n" + appMessagesEn,
  sk: skSource + "\n" + localValidationSk + "\n" + postmanSk + "\n" + printedSk + "\n" + outgoingSk + "\n" + recordDocumentsSk + "\n" + answersSk + "\n" + receivedSk + "\n" + receivedPageSk + "\n" + checklistSk + "\n" + connectSetupSk + "\n" + connectReviewSk + "\n" + salesSk + "\n" + tableFinderSk + "\n" + serverSk + "\n" + messagesSk + "\n" + hintsSk + "\n" + appMessagesSk,
  cs: csSource + "\n" + localValidationCs + "\n" + postmanCs + "\n" + printedCs + "\n" + outgoingCs + "\n" + recordDocumentsCs + "\n" + answersCs + "\n" + receivedCs + "\n" + receivedPageCs + "\n" + checklistCs + "\n" + connectSetupCs + "\n" + connectReviewCs + "\n" + salesCs + "\n" + tableFinderCs + "\n" + serverCs + "\n" + messagesCs + "\n" + hintsCs + "\n" + appMessagesCs,
  hu: huSource + "\n" + localValidationHu + "\n" + postmanHu + "\n" + printedHu + "\n" + outgoingHu + "\n" + recordDocumentsHu + "\n" + answersHu + "\n" + receivedHu + "\n" + receivedPageHu + "\n" + checklistHu + "\n" + connectSetupHu + "\n" + connectReviewHu + "\n" + salesHu + "\n" + tableFinderHu + "\n" + serverHu + "\n" + messagesHu + "\n" + hintsHu + "\n" + appMessagesHu,
};
const { serverMessageKeys, translateMessageArgs, translateSystemMessage } = serverMessages(
  enSource + "\n" + localValidationEn + "\n" + messagesEn + "\n" + serverEn + "\n" + appMessagesEn,
  serverEn + "\n" + messagesEn + "\n" + appMessagesEn,
  translate,
  (value) => formatLocalDateTime(value, "minute"),
);
export { translateSystemMessage };
const bundles: Partial<Record<Language, FluentBundle>> = {};

function getBundle(language: Language): FluentBundle {
  const cached = bundles[language];
  if (cached) return cached;
  const bundle = new FluentBundle(language, { useIsolating: false });
  const errors = bundle.addResource(new FluentResource(sources[language]));
  if (errors.length > 0) console.error(`Invalid ${language} Fluent catalogue`, errors);
  bundles[language] = bundle;
  return bundle;
}

let current: Language = "en";
const listeners = new Set<() => void>();

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "sk" || value === "cs" || value === "hu";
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
  let bundle = getBundle(current);
  let message = bundle.getMessage(key);
  if (!message && current !== "en") {
    bundle = getBundle("en");
    message = bundle.getMessage(key);
  }
  if (!message?.value) return `⟪${key}⟫`;
  const errors: Error[] = [];
  const value = bundle.formatPattern(message.value, args, errors);
  if (errors.length > 0) console.error(`Could not format Fluent message "${key}"`, errors);
  return value;
}

export function hasTranslation(key: string): boolean {
  return getBundle(current).hasMessage(key) || (current !== "en" && getBundle("en").hasMessage(key));
}

function errorRecord(error: unknown): Record<string, unknown> | null {
  if (error !== null && typeof error === "object") return error as Record<string, unknown>;
  if (typeof error !== "string") return null;
  try {
    const parsed = JSON.parse(error);
    return parsed !== null && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

const rawErrorKeys: Record<string, string> = {
  "not connected": "error-not-connected",
  "not connected: run login first": "error-not-connected",
  "not authenticated": "error-not-authenticated",
  "session expired": "error-session-expired",
  "Passwords do not match": "msg-passwords-do-not-match",
  "Password must be at least 8 characters": "msg-password-must-be-at-least-8-characters",
  "Record ID must be greater than zero": "error-record-id-positive",
  "Record position must be greater than zero": "error-record-position-positive",
  "Navigation lookup returned no record ID": "error-navigation-no-record-id",
  "Navigation lookup returned an invalid response": "error-navigation-invalid-response",
  "data must be object": "error-data-object-required",
  "CSV path is required": "error-csv-path-required",
  "CSV file is empty": "error-csv-empty",
  "CSV record has unterminated quote": "error-csv-unterminated-quote",
  "CSV is missing the column header row": "error-csv-column-header-missing",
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
  "no config dir": "error-config-directory-unavailable",
  "Authentication required": "error-auth-required",
  "Failed to encode auth header": "error-auth-required",
  "GRPC_ENDPOINT is not a valid URI": "error-grpc-endpoint-invalid",
  "invalid endpoint": "error-grpc-endpoint-invalid",
  "Failed to create gRPC channel": "error-grpc-connect",
  "gRPC connect failed": "error-grpc-connect",
  "Record navigation mode is unavailable": "error-navigation-mode-unavailable",
  "Select a table first": "error-select-table-first",
  "Navigation mode must be inherit, id, or position": "error-navigation-mode-override",
  "Navigation mode must be id or position": "error-navigation-mode-default",
  "Invalid config setting 'connection.grpc_endpoint': endpoint cannot be empty.": "error-endpoint-empty",
  "Invalid config setting 'connection.grpc_endpoint': expected an HTTP or HTTPS endpoint.": "error-endpoint-http",
  "Invalid config setting 'colors.theme': theme cannot be empty.": "error-theme-empty",
};

const grpcStatusKeys: Record<string, string> = {
  InvalidArgument: "error-server-invalid-argument",
  FailedPrecondition: "error-server-failed-precondition",
  NotFound: "error-server-not-found",
  AlreadyExists: "error-server-already-exists",
  PermissionDenied: "error-server-permission-denied",
  Unauthenticated: "error-server-unauthenticated",
  Aborted: "error-server-conflict",
  Unavailable: "error-server-unavailable",
  DeadlineExceeded: "error-server-timeout",
  ResourceExhausted: "error-server-resource-exhausted",
  Cancelled: "error-server-cancelled",
  Unimplemented: "error-server-unimplemented",
  OutOfRange: "error-server-out-of-range",
  DataLoss: "error-server-data-loss",
  Internal: "error-server-internal",
  Unknown: "error-server-unknown-status",
};

const grpcCodeKeys: Record<number, string> = {
  1: grpcStatusKeys.Cancelled,
  2: grpcStatusKeys.Unknown,
  3: grpcStatusKeys.InvalidArgument,
  4: grpcStatusKeys.DeadlineExceeded,
  5: grpcStatusKeys.NotFound,
  6: grpcStatusKeys.AlreadyExists,
  7: grpcStatusKeys.PermissionDenied,
  8: grpcStatusKeys.ResourceExhausted,
  9: grpcStatusKeys.FailedPrecondition,
  10: grpcStatusKeys.Aborted,
  11: grpcStatusKeys.OutOfRange,
  12: grpcStatusKeys.Unimplemented,
  13: grpcStatusKeys.Internal,
  14: grpcStatusKeys.Unavailable,
  15: grpcStatusKeys.DataLoss,
  16: grpcStatusKeys.Unauthenticated,
};

function translateRawError(message: string): string | null {
  const key = serverMessageKeys.get(message) ?? rawErrorKeys[message];
  if (key) return translate(key);
  const systemMessage = translateSystemMessage(message);
  if (systemMessage !== message) return systemMessage;
  const recordId = /^Invalid record ID: (.+)$/.exec(message);
  if (recordId) return translate("error-record-id-invalid", { value: recordId[1] });
  const position = /^Invalid record position: (.+)$/.exec(message);
  if (position) return translate("error-record-position-invalid", { value: position[1] });
  const mode = /^Unknown record navigation mode: (.+)$/.exec(message);
  if (mode) return translate("error-navigation-mode-unknown", { value: mode[1] });
  const selectedProfile = /^Selected profile '(.+)' is not available$/.exec(message);
  if (selectedProfile) return translate("error-profile-unavailable", { profile: selectedProfile[1] });
  const openCsv = /^Failed to open CSV '(.+)': (.+)$/.exec(message);
  if (openCsv) return translate("error-csv-open-failed", { path: openCsv[1], detail: openCsv[2] });
  const ambiguousCsv = /^CSV header is ambiguous\. Matches: (.+)\. Select profile\/table before importing\.$/.exec(message);
  if (ambiguousCsv) return translate("error-csv-header-ambiguous", { matches: ambiguousCsv[1] });
  const portableFilename = /^Filename '(.+)' is not portable$/.exec(message);
  if (portableFilename) return translate("error-filename-portable", { filename: portableFilename[1] });
  const overwrite = /^Refusing to overwrite existing file '(.+)'$/.exec(message);
  if (overwrite) return translate("error-file-exists", { path: overwrite[1] });
  const createExport = /^Failed to create export file '(.+)': (.+)$/.exec(message);
  if (createExport) return translate("error-export-file-create", { path: createExport[1], detail: createExport[2] });
  const previewLimit = /^Cannot preview (\d+) rows from '(.+)': limit is (\d+)$/.exec(message);
  if (previewLimit) return translate("error-preview-row-limit", { count: Number(previewLimit[1]), table: previewLimit[2], limit: Number(previewLimit[3]) });
  const exportLimit = /^Cannot export (\d+) rows from '(.+)': row positions limited to (\d+)$/.exec(message);
  if (exportLimit) return translate("error-export-row-limit", { count: Number(exportLimit[1]), table: exportLimit[2], limit: Number(exportLimit[3]) });
  const rowPosition = /^Row position (\d+) exceeds supported range$/.exec(message);
  if (rowPosition) return translate("error-row-position-range", { position: Number(rowPosition[1]) });
  const unknownShortcut = /^Unknown shortcut '(.+)'$/.exec(message);
  if (unknownShortcut) return translate("error-shortcut-unknown", { shortcut: unknownShortcut[1] });
  const invalidBoolean = /^Invalid boolean value '(.+)': (.+)$/.exec(message);
  if (invalidBoolean) return translate("error-boolean-invalid", { value: invalidBoolean[1] });
  const invalidInteger = /^Invalid (?:64|32)-bit integer '(.+)'(?:: .+)?$/.exec(message);
  if (invalidInteger) return translate("error-integer-invalid", { value: invalidInteger[1] });
  const invalidDecimal = /^Invalid decimal '(.+)': (.+)$/.exec(message);
  if (invalidDecimal) {
    const detailKeys: Record<string, string> = {
      "Decimal must contain between 1 and 128 characters": "ui-decimal-must-contain-between-1-and-128-characters",
      "Decimal must contain digits": "ui-decimal-must-contain-digits",
      "Decimal must use canonical base-10 notation": "ui-decimal-must-use-canonical-base-10-notation",
    };
    return translate("error-decimal-invalid", { value: invalidDecimal[1], detail: detailKeys[invalidDecimal[2]] ? translate(detailKeys[invalidDecimal[2]]) : invalidDecimal[2] });
  }
  const importDescriptor = /^Failed to load import descriptor for '(.+)'(?:: (.+))?$/.exec(message);
  if (importDescriptor) return translate("error-import-descriptor-load", { table: importDescriptor[1], detail: importDescriptor[2] ?? "" });
  const importStage = /^Failed to stage chunk for table '(.+)'(?:: (.+))?$/.exec(message);
  if (importStage) return translate("error-import-stage", { table: importStage[1], detail: importStage[2] ?? "" });
  const partialRole = /^Role '(.+)' was created, but granting (.+) on (.+) failed: (.+)$/.exec(message);
  if (partialRole) return translate("error-role-grant-partial", { role: partialRole[1], action: partialRole[2], object: partialRole[3], detail: partialRole[4] });
  const configSetting = /^Invalid config setting '(.+)': expected (a string|an integer|an integer from 10 to 24|true or false|en, sk, cs, or hu)\.$/.exec(message);
  if (configSetting) {
    const expectationKeys: Record<string, string> = {
      "a string": "error-setting-string",
      "an integer": "error-setting-integer",
      "an integer from 10 to 24": "error-setting-font-size",
      "true or false": "error-setting-boolean",
      "en, sk, cs, or hu": "error-setting-language",
    };
    return translate(expectationKeys[configSetting[2]], { path: configSetting[1] });
  }
  const invalidConfigSetting = /^Invalid config setting '(.+)': (.+)\.$/.exec(message);
  if (invalidConfigSetting) return translate("error-setting-detail-invalid", { path: invalidConfigSetting[1], detail: invalidConfigSetting[2] });
  const settingsPatch = /^Invalid settings patch '(.+)': expected (a string|a non-empty string|an integer from 10 to 24|true or false|en, sk, cs, or hu|a valid HTTP or HTTPS endpoint)\.$/.exec(message);
  if (settingsPatch) return translate("error-settings-value-invalid", { path: settingsPatch[1] });
  const unsupportedSetting = /^Unsupported settings key '(.+)'\.$/.exec(message);
  if (unsupportedSetting) return translate("error-settings-key-unsupported", { path: unsupportedSetting[1] });
  const configFile = /^(Failed to read|Failed to parse|Failed to write|Failed to replace) config\.toml: (.+)$/.exec(message);
  if (configFile) return translate("error-config-file-operation", { detail: configFile[2] });
  const configDirectory = /^Failed to create config directory: (.+)$/.exec(message);
  if (configDirectory) return translate("error-config-directory-create", { detail: configDirectory[1] });
  const navigationFile = /^Invalid form_navigation\.toml: (.+)$/.exec(message);
  if (navigationFile) return translate("error-navigation-config-invalid", { detail: navigationFile[1] });
  const navigationWrite = /^Failed to write form_navigation\.toml: (.+)$/.exec(message);
  if (navigationWrite) return translate("error-navigation-config-write", { detail: navigationWrite[1] });
  const invalidEndpoint = /^Invalid endpoint: (.+)$/.exec(message);
  if (invalidEndpoint) return translate("error-grpc-endpoint-invalid");
  const templateRead = /^Failed to read template '(.+)': (.+)$/.exec(message);
  if (templateRead) return translate("error-template-read", { path: templateRead[1], detail: templateRead[2] });
  const exportDirectory = /^Failed to create export directory '(.+)': (.+)$/.exec(message);
  if (exportDirectory) return translate("error-export-directory-create", { path: exportDirectory[1], detail: exportDirectory[2] });
  const exportFinish = /^Failed to finish export file '(.+)': (.+)$/.exec(message);
  if (exportFinish) return translate("error-export-file-finish", { path: exportFinish[1], detail: exportFinish[2] });
  if (/^(?:missing field|invalid type|unknown variant|unknown field|expected )/i.test(message)) return translate("error-invalid-server-data");
  const grpcStatus = /status: ([A-Za-z]+), message:/.exec(message);
  if (grpcStatus && current !== "en") {
    const summary = translate(grpcStatusKeys[grpcStatus[1]] ?? "error-server-unknown-status");
    const quoted = /message: ("(?:\\.|[^"\\])*")/.exec(message);
    if (quoted) {
      try {
        const detail = translateSystemMessage(JSON.parse(quoted[1]));
        return detail && detail !== summary ? `${summary}\n\n${detail}` : summary;
      } catch {}
    }
    return summary;
  }
  const grpcOperation = /^([A-Z][A-Za-z0-9]+) failed: (.+)$/.exec(message);
  if (grpcOperation) return translate("error-server-operation-failed", { operation: grpcOperation[1], detail: grpcOperation[2] });
  return null;
}

export function translateAccountingDescription(description: string): string {
  if (/^(?:Annual profit\/loss transfer|Reversal of profit\/loss transfer|Closing currency revaluation|Reversal of currency revaluation), run \d+$/.test(description)
    || /^(?:Closing|Reverse) revaluation of .+ at \d{4}-\d{2}-\d{2}$/.test(description)) {
    return translateSystemMessage(description);
  }
  return description;
}

/** Formats structured backend errors in the UI's active language. */
export function translateError(error: unknown): string {
  const value = errorRecord(error);
  const explicitKey = value?.i18n_key ?? value?.translation_key ?? value?.message_key;
  const args = errorRecord(value?.args) as TranslationArgs | null;
  if (typeof explicitKey === "string" && hasTranslation(explicitKey)) {
    const detail = translate(explicitKey, args ? translateMessageArgs(args, 0) : undefined);
    if (value?.kind === "grpc" && typeof value.code === "number") {
      const summary = translate(grpcCodeKeys[value.code] ?? "error-server-unknown-status");
      return detail === summary ? summary : `${summary}\n\n${detail}`;
    }
    return detail;
  }

  if (value?.kind === "grpc" && typeof value.code === "number") {
    const summary = translate(grpcCodeKeys[value.code] ?? "error-server-unknown-status");
    const rawDetail = typeof value.message === "string" ? value.message.trim() : "";
    const detail = rawDetail ? translateRawError(rawDetail) ?? rawDetail : "";
    if (detail && detail.localeCompare(summary, undefined, { sensitivity: "accent" }) !== 0) {
      return `${summary}\n\n${detail}`;
    }
    return summary;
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

/** A refusal in its own words. The general sentence about the current state would only blame our server. */
export function translateRefusal(error: unknown): string {
  const value = errorRecord(error);
  return translateError(value?.kind === "grpc" && value.code === 9 ? { ...value, kind: undefined } : error);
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
