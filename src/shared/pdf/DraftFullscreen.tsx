import { useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { FullscreenView } from "@/shared/layout/FullscreenView";
import { Button } from "@/shared/ui/button";

export function DraftFullscreen({ pages }: { pages: readonly string[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!pages.length) return null;
  return <>
    <Button ref={button} type="button" size="icon-sm" variant="outline" aria-haspopup="dialog"
      aria-label={t("pdf-fullscreen")} title={t("pdf-fullscreen")} onClick={() => setOpen(true)}>
      <Maximize2 />
    </Button>
    <FullscreenView open={open} onOpenChange={setOpen} title={t("gui-preview")} returnFocusRef={button}>
      {pages.map((url, index) => <img key={url} src={url} loading="lazy"
        alt={t("reports-page", { page: index + 1, pages: pages.length })} className="h-full w-full shrink-0 object-contain" />)}
    </FullscreenView>
  </>;
}
