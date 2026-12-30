export type MapCamera = {
  x: number;
  y: number;
  zoom: number;
  /** The two zoom bands overlap, so a saved zoom alone cannot restore the layout. */
  overview?: boolean;
  /** Keep a root field in view when toggling values on the same record. */
  anchor?: { id: string; x: number; y: number };
};

export type MapRow = {
  id: string;
  label: string;
  value?: string;
  formula?: string;
  detail?: string;
  status?: string;
  open?: "expand" | "collapse";
};

export type MapNode = {
  id: string;
  title: string;
  subtitle?: string;
  rows: MapRow[];
  offset?: number;
  hasNext?: boolean;
};

/** Both endpoints are globally unique row IDs. Direction is source to result. */
export type MapEdge = { from: string; to: string };
export type MapGraph = { rootId: string; nodes: MapNode[]; edges: MapEdge[] };

export type RecordMapCanvasProps = {
  graph: MapGraph;
  partial?: boolean;
  camera: MapCamera | null;
  selected: string | null;
  onSelect: (rowId: string | null) => void;
  onOpen: (rowId: string) => void;
  onPage: (nodeId: string, direction: -1 | 1) => void;
  onCameraChange: (camera: MapCamera) => void;
};
