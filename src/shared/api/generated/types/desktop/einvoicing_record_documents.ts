// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as desktop_einvoicing_printed from "../desktop/einvoicing_printed.ts";

export type DocumentLayout = { Template: desktop_einvoicing_printed.TemplateChoice } | { Standard: {
  document: number;
  language: number;
} };
