// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type DocumentSource = "Inbox" | "Delivery";

export type OriginalFile = "Inbox" | "Delivery" | "Evidence";

export type ReceivedQueryInput = {
  profile_name: string;
  channel: string;
  before_id: string;
  text: string;
  received_from: string;
  received_to: string;
  view: number;
  year: string;
  page_size?: number;
};

export type ReceivedTarget = {
  profile_name: string;
  channel: string;
  id: string;
};
