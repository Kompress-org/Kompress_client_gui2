// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type * as desktop_record from "../desktop/record.ts";

export type Approval = {
  preview_token: string;
  operation: desktop_record.SaveOperation;
};

export type DuplicateOptions = {
  include_posting_children: boolean;
  refresh_copied: boolean;
};

export type DuplicateRequestSource = {
  id: string;
  revision: string;
};

export type DuplicateSource = {
  id: string;
  revision: string;
  inheritedInstants?: Record<string, string>;
};

export type DuplicateSourceInput = {
  id: string;
  revision: string;
  inheritedInstants?: Record<string, string>;
};
