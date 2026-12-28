import { useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { LoaderCircle } from "lucide-react";

import type { AuthSession } from "@/shared/api/transport";
import { FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { ConfirmDialog } from "@/shared/layout/ConfirmDialog";
import { DialogPortalContainer } from "@/shared/ui/dialog";
import { pageHasUnsavedChanges } from "@/shared/utils/unsaved";
import { hasUnsavedCodes } from "@/auth/two_factor/recoveryCopies";
import { useAuth } from "@/auth/store";
import { currentGeneration } from "./context";
import { lockSignOutReview, sameLockReview } from "./lockSignOut";
import { Button } from "@/shared/ui/button";
import { Hint } from "@/shared/ui/hint";
import { useTranslation } from "@/i18n";
import LoginPage from "@/auth/LoginPage";
import { useConnection } from "@/connection_management/store";
import type { ConnectionLock } from "./recovery";

/** Covers the mounted pages during a long outage, so everything behind it survives untouched. */
export function ConnectionLockOverlay({ lock, signInActive, onSession, onSignOut }: {
  lock: ConnectionLock;
  signInActive: () => boolean;
  onSession: (session: AuthSession) => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const endpoint = useConnection((state) => state.endpoint);
  const [leaving, setLeaving] = useState(false);
  const signingOut = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const codes = useAuth(state => state.enrollmentCodes);
  const [review, setReview] = useState<ReturnType<typeof lockSignOutReview>>();
  const locked = lock !== "none";
  useEffect(() => { setReview(undefined); }, [lock, codes, endpoint]);

  useEffect(() => {
    if (!locked) return;
    // Page shortcuts listen on window; none of them may act on the hidden pages.
    const stop = (event: KeyboardEvent) => {
      if (event.key === "F5" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r")) event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("keydown", stop);
    return () => document.removeEventListener("keydown", stop);
  }, [locked]);

  if (!locked) return null;

  function leave() {
    if (signingOut.current) return;
    signingOut.current = true;
    setLeaving(true);
    void onSignOut().finally(() => { signingOut.current = false; setLeaving(false); });
  }
  const signOut = <Button type="button" variant="outline" size="sm" className="max-sm:h-10 max-sm:w-full" disabled={leaving || !!review} onClick={() => {
    const pending = lockSignOutReview(lock, currentGeneration(), codes, pageHasUnsavedChanges(), !!document.querySelector("[data-unsent-chat]"));
    if (pending) setReview(pending);
    else leave();
  }}>{t("nav-sign-out")}</Button>;

  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          ref={container}
          aria-describedby={undefined}
          className="fixed inset-0 z-[100] overflow-y-auto bg-muted outline-hidden"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogPrimitive.Title className="sr-only">{t("connection-lost-title")}</DialogPrimitive.Title>
          {lock === "waiting" ? (
            <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-4 p-4 sm:p-6">
              <h2 aria-hidden="true" className="flex items-center gap-1.5 text-xl font-semibold">{t("connection-lost-title")}<Hint id="connection-lost-description" /></h2>
              {endpoint && <p className="break-all text-sm text-muted-foreground">{endpoint}</p>}
              <div role="status" className="flex items-center gap-2 text-sm">
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                {t("connection-reconnecting")}
              </div>
              <div>{signOut}</div>
            </div>
          ) : (
            <LoginPage resume={{
              acceptSession: onSession,
              active: signInActive,
              notice: <FeedbackAlert tone="warning"><div className="space-y-2"><p>{t("connection-lost-sign-in")}</p>{signOut}</div></FeedbackAlert>,
            }} />
          )}
          {review && container.current && <DialogPortalContainer.Provider value={container.current}>
            <ConfirmDialog open destructive
              title={t("lock-discard-title")}
              description={review.pageDirty || review.chatDirty ? t("lock-discard-detail") : undefined}
              confirmLabel={t("nav-sign-out")}
              onOpenChange={open => { if (!open) setReview(undefined); }}
              onConfirm={() => {
                setReview(undefined);
                if (sameLockReview(review, lock, currentGeneration(), useAuth.getState().enrollmentCodes)) leave();
              }}>
              {hasUnsavedCodes(codes) && <p className="text-sm">{t("recovery-close-detail", { count: codes.length })}</p>}
            </ConfirmDialog>
          </DialogPortalContainer.Provider>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
