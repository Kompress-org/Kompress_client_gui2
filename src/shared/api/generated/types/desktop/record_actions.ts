// Written by `yarn contracts` from the Rust sources. Change those, never this file.
import type { Int64 } from "../../../../utils/int64.ts";
import type * as proto_common from "../proto/common.ts";
import type * as proto_tables_data from "../proto/tables_data.ts";

export type BlockerGroup = {
  table: string;
  count: number;
  more: boolean;
  ids: Int64[];
};

export type DeletionBlockers = {
  groups: BlockerGroup[];
  restricted: boolean;
};

export type LedgerMovement = {
  column: string;
  entryId: Int64 | null;
  balance: proto_common.CellValueKind | null;
  unit: string;
  added: proto_common.CellValueKind | null;
  subtracted: proto_common.CellValueKind | null;
  createdAt: string | null;
  corrects: Int64 | null;
};

export type LockedColumn = {
  column: string;
  table: string;
};

export type RecordAction = "add_manual_lock" | "remove_manual_lock" | "retire" | "restore";

export type RecordState = "open" | "locked" | "sealed" | "unknown";

export type RecordStatus = {
  supported: boolean;
  dynamic: boolean;
  lockState: RecordState;
  deliveryState: proto_tables_data.RecordDelivery;
  deliveryReason: string;
  manual: boolean;
  retired: string | null;
  inherited: boolean;
  ownerTable: string | null;
  ownerId: Int64 | null;
  ownerRetired: boolean;
  revision: Int64;
  lockedColumns: LockedColumn[];
  availableActions: RecordAction[];
};

export type RetiredRecord = {
  id: Int64;
  revision: Int64;
  at: string;
  label: string[];
  sealed: boolean;
  ownerRetired: boolean;
};

export type RetiredRecords = {
  rows: RetiredRecord[];
  more: boolean;
};
