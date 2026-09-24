import { Link } from "react-router-dom";
import { useConnection } from "@/stores/app";

export function ActiveConnection() {
  const connection = useConnection((state) => state.active);
  return <div className="flex flex-wrap items-center gap-2 border-b px-4 py-1 text-sm">
    <Link to="/settings?tab=connection" className="font-medium underline-offset-2 hover:underline" title="Change server">{connection?.name ?? "Connections"}</Link>
    {connection && <><span className="truncate text-muted-foreground" title={connection.endpoint}>{connection.endpoint}</span></>}
  </div>;
}
