// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";

export type ReviewedPosting = {
  templateId: Int64;
  document: string;
  date: string;
  inputs: Record<string, string>;
  reviewToken: string;
};
