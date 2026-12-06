import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import { toast } from "sonner";
import { eshopApi } from "@/modules/eshop/api";
import { translate as tr, translateError } from "@/i18n";
import { useAuth } from "@/auth/store";
import { useWorkspace } from "@/workspace/store";
import { useCustomEshopAvailability } from "./useCustomEshopAvailability";
import { SyncState, type SyncStatus } from "./api";

/**
 * Shows the eshop background sender's results as one toast per profile,
 * updated in place: sent, retrying (the shop is unreachable), waiting for the
 * next Synchronize, or needing review. Saves never wait for the shop; this is
 * how the user learns that a change has not reached it yet.
 */
export function useEshopSyncNotices() {
  const available = useCustomEshopAvailability();
  const authenticated = useAuth(s => s.authenticated);
  const profile = useWorkspace(s => s.selectedProfile);
  const navigate = useNavigate();
  useEffect(() => {
    if (!available || !authenticated || !profile) return;
    let disposed = false;
    let resubscribe: number | undefined;
    const subscribe = () => { void eshopApi.eshopWatchSync(profile).catch(() => {}); };
    const listeners = Promise.all([
      listen<SyncStatus>("eshop-sync", ({ payload }) => {
        if (!disposed && payload.profile_name === profile) show(payload, () => navigate("/eshop"), () => void eshopApi.eshopSynchronize(profile).catch(error => toast.error(translateError(error))));
      }),
      // The server ended the stream (restart, network); subscribe again.
      listen("eshop-sync-ended", () => { if (!disposed) resubscribe = window.setTimeout(subscribe, 5_000); }),
    ]);
    subscribe();
    return () => {
      disposed = true;
      window.clearTimeout(resubscribe);
      void listeners.then(unlisten => unlisten.forEach(stop => stop()));
    };
  }, [available, authenticated, profile, navigate]);
}

function show(status: SyncStatus, openEshop: () => void, synchronize: () => void) {
  const id = `eshop-sync-${status.profile_name}`;
  switch (status.state) {
    case SyncState.Sent:
      toast.success(tr("eshop-toast-sent", { count: status.sent }), { id });
      break;
    case SyncState.Retrying:
      toast.warning(tr("eshop-toast-retrying", { count: status.pending, time: new Date(status.next_retry_at).toLocaleTimeString() }),
        { id, description: status.message, duration: 10_000 });
      break;
    case SyncState.Waiting:
      toast.error(tr("eshop-toast-waiting", { count: status.pending }),
        { id, description: status.message, duration: Infinity, action: { label: tr("eshop-sync"), onClick: synchronize } });
      break;
    case SyncState.Attention:
      toast.warning(tr("eshop-toast-attention", { count: status.attention }),
        { id, duration: Infinity, action: { label: tr("eshop-title"), onClick: openEshop } });
      break;
  }
}
