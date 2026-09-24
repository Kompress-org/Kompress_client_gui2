import { Server } from "lucide-react";
import { useConnection } from "@/stores/app";

export function ActiveConnection() {
  const connection = useConnection((state) => state.active);
  return <>
    <Server />
    <span className="min-w-0 break-all">{connection?.name ?? "Connections"}</span>
  </>;
}
