// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_posting_templates from "../proto/posting_templates.ts";

export type PostingPreview = {
  reviewed: ReviewedPosting;
} & proto_posting_templates.PostingTemplatePreview;

export type ReviewedPosting = {
  templateId: Int64;
  document: string;
  date: string;
  inputs: Record<string, string>;
  reviewToken: string;
};
