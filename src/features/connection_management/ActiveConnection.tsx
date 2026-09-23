import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { connectionsApi, type Connection } from "./api";

export function ActiveConnection() {
  const [connection, setConnection] = useState<Connection | null>(null);
  useEffect(() => {
    let active = true;
    void connectionsApi.active().then((value) => { if (active) setConnection(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return <div className="flex flex-wrap items-center gap-2 border-b px-4 py-1 text-sm">
    <Link to="/connections" className="font-medium underline-offset-2 hover:underline">{connection?.name ?? "Connections and devices"}</Link>
    {connection && <><span className="rounded border px-2 text-xs">{connection.environment}</span><span className="truncate text-muted-foreground" title={connection.endpoint}>{connection.endpoint}</span></>}
  </div>;
}
