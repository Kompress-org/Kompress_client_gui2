// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type FollowedCurrency = {
  currency: string;
  paired: string;
  clear_amounts: boolean;
  notice: string | null;
};
