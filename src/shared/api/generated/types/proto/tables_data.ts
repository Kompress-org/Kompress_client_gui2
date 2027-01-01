// Written by `yarn contracts` from the Rust sources. Change those, never this file.

export type DataMenuField = {
  column: string;
  linkColumn?: string;
};

export type DataMenuFieldInput = {
  column: string;
  linkColumn?: string;
};

export type DataMenuLayout = {
  order: DataMenuField[];
  hidden: DataMenuField[];
};

export type DataMenuLayoutInput = {
  order: DataMenuFieldInput[];
  hidden: DataMenuFieldInput[];
};
