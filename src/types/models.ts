export type TableItem = {
  name: string;
  profileName: string;
  dependenciesJson: string;
  definitionId: string;
};

export type CatalogColumn = {
  name: string;
  fieldType: string;
  required: boolean;
  currency: string;
  behavior: string;
};

export type RecordField = {
  name: string;
  label: string;
  value: string;
  displayValue: string;
  dataType: string;
  editable: boolean;
  linkTarget: string;
  diagnostic: string;
  diagnosticSeverity: string;
  details: string;
  modified: boolean;
  boolean: boolean;
  integer: boolean;
  decimal: boolean;
  date: boolean;
  time: boolean;
  datetime: boolean;
  email: boolean;
  sensitive: boolean;
  phone: boolean;
  iban: boolean;
  creditCard: boolean;
  gtin: boolean;
  currency: string;
  childReference: boolean;
  carryRule: string;
  carryWritable: boolean;
  dateYear: number;
  dateMonth: number;
  dateDay: number;
  timeHour: number;
  timeMinute: number;
  timeSecond: number;
};

export type LedgerPreviewLine = {
  number: string;
  account: string;
  debit: string;
  credit: string;
  source: string;
  description: string;
};

export type CarryPreviewLine = {
  field: string;
  rule: string;
  value: string;
};

export type SuggestionItem = {
  display: string;
  value: string;
};

export type SearchHitItem = {
  id: string;
  tableName: string;
  profileName: string;
  label: string;
  preview: string;
};

export type DocumentItem = {
  id: string;
  version: number;
  label: string;
  updatedAt: string;
};

export type ArchivedRowItem = {
  id: string;
  version: string;
  label: string;
};

export type RoleItem = {
  name: string;
  kind: string;
  parent: string;
  builtIn: boolean;
  usersText: string;
  editable: boolean;
  removable: boolean;
  reason: string;
};

export type UserItem = {
  username: string;
  email: string;
  role: string;
  editable: boolean;
};

export type GrantCell = {
  action: string;
  allowed: boolean;
  direct: boolean;
  inherited: boolean;
};

export type GrantRow = {
  object: string;
  label: string;
  note: string;
  wildcard: boolean;
  cells: GrantCell[];
};

export type GrantGroup = {
  title: string;
  global: boolean;
  rows: GrantRow[];
};

export type DesignColumn = {
  columnId: string;
  name: string;
  fieldType: string;
  required: boolean;
  renameable: boolean;
  position: number;
  removable: boolean;
  selectedForRemoval: boolean;
};

export type DesignHistoryEntry = {
  tableName: string;
  oldName: string;
  newName: string;
  createdAt: string;
};

export type BuilderColumn = {
  name: string;
  fieldType: string;
  indexed: boolean;
  quantityLedger: boolean;
  required: boolean;
  rounded: boolean;
  currency: string;
};

export type EcbBatch = {
  batchId: string;
  status: string;
  window: string;
  endpoint: string;
  startedAt: string;
  completedAt: string;
  duration: string;
  verifiedThrough: string;
  observations: string;
  error: string;
};

export type RateCurrencyRow = {
  currency: string;
  defaultSource: string;
  sources: string;
};

export type EvidenceRow = {
  title: string;
  detail: string;
};

export type CatalogTableItem = {
  name: string;
  starterQuery: string;
  columns: string;
};

export type AnalyticsRow = {
  cells: string[];
};

export type AnalyticsChartPoint = {
  label: string;
  series: string;
  value: number;
  x: number;
  y: number;
};

export type ImportMappingRow = {
  destinationKey: string;
  destination: string;
  dataType: string;
  required: boolean;
  chosenSource: string;
  example: string;
};

export type ConnectionStatus = "connecting" | "ready" | "error";

export type GuiRoute =
  | "login"
  | "register"
  | "home"
  | "tables"
  | "record"
  | "settings"
  | "search"
  | "import"
  | "export"
  | "documents"
  | "history"
  | "print"
  | "change-password"
  | "permissions"
  | "design"
  | "create-table"
  | "logic"
  | "validation"
  | "exchange-rates"
  | "analytics";
