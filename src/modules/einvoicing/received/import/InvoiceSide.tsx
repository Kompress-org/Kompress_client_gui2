import { useEffect, useState, type ReactNode } from "react";
import { translate as tr, translateRefusal } from "@/i18n";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { PdfViewer } from "@/shared/pdf/PdfViewer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { CopyKind, CopyState, DocumentSource, einvoicingApi, OriginalFile, type ReceivedDocument } from "../../api";
import { ReadableInvoice } from "../readable/ReadableInvoice";
import { ReceivedFiles } from "../ReceivedFiles";

type Item = Pick<ReceivedDocument, "id" | "channel" | "copies">;
const View = { Pdf: "pdf", Data: "data" } as const;
type View = typeof View[keyof typeof View];

/** The invoice as it came. A PDF kept with us is shown first. The page made from the XML always works. */
export function InvoiceSide({ profile, item, pdf }: { profile: string; item: Item; /** The person came for the PDF, also when it is not kept yet. */ pdf?: boolean }) {
  const copy = item.copies.find(({ kind }) => kind === CopyKind.Pdf)?.state;
  const [view, setView] = useState<View>(copy === CopyState.Saved || (pdf && copy === CopyState.Waiting) ? View.Pdf : View.Data);
  // The PDF stays open behind the other view. One that is not kept yet is asked for only when somebody wants it.
  const [opened, setOpened] = useState(view === View.Pdf);
  const readable = <Readable profile={profile} item={item} />;
  function show(next: string) {
    setView(next === View.Pdf ? View.Pdf : View.Data);
    if (next === View.Pdf) setOpened(true);
  }
  const panel = "flex min-h-0 min-w-0 flex-col gap-3 data-[state=inactive]:hidden";
  return <section aria-label={tr("received-import-invoice")} className="flex h-full min-w-0 flex-col gap-3">
    {copy === CopyState.Saved || copy === CopyState.Waiting ? <Tabs value={view} onValueChange={show} className="min-h-0 min-w-0 flex-1">
      <TabsList aria-label={tr("received-import-invoice")}>
        <TabsTrigger value={View.Pdf}>PDF</TabsTrigger>
        <TabsTrigger value={View.Data}>{tr("received-import-data")}</TabsTrigger>
      </TabsList>
      <TabsContent value={View.Pdf} forceMount={opened || undefined} className={panel}>
        <Pdf profile={profile} item={item}>{readable}</Pdf>
      </TabsContent>
      <TabsContent value={View.Data} forceMount className={panel}>{readable}</TabsContent>
    </Tabs> : <>
      {copy === CopyState.Unavailable && <p className="text-sm text-muted-foreground">{tr("received-import-no-pdf")}</p>}
      {readable}
    </>}
    <div className="max-h-40 shrink-0 overflow-auto empty:hidden"><ReceivedFiles profile={profile} item={item} /></div>
  </section>;
}

function Readable({ profile, item: { id, channel } }: { profile: string; item: Item }) {
  const [xml, setXml] = useState<string>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    void einvoicingApi.originalFile(OriginalFile.Inbox, { profile_name: profile, channel, id }).then(xml => { if (active) setXml(xml); },
      cause => { if (active) setError(translateRefusal(cause)); });
    return () => { active = false; };
  }, [profile, channel, id, attempt]);
  if (error) return <ErrorAlert>{error}<RefreshButton onRefresh={() => setAttempt(value => value + 1)} /></ErrorAlert>;
  if (xml === undefined) return <LoadingStatus label={tr("common-loading")} />;
  return <div tabIndex={0} className="max-h-[60dvh] min-h-0 min-w-0 overflow-auto rounded-lg border p-4 @5xl:max-h-none @5xl:flex-1">
    <ReadableInvoice xml={xml} />
  </div>;
}

/** Without the PDF its children stand in for it, so the place is never empty. */
function Pdf({ profile, item: { id, channel }, children }: { profile: string; item: Item; children: ReactNode }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let created = "";
    void einvoicingApi.invoicePdf(DocumentSource.Inbox, { profile_name: profile, channel, id }).then(({ bytes }) => {
      if (!active) return;
      created = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setUrl(created);
    }).catch(cause => { if (active) setError(translateRefusal(cause)); });
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [profile, channel, id]);
  if (error) return <>
    <FeedbackAlert tone="warning"><p>{tr("received-import-pdf-failed")}</p><p>{error}</p></FeedbackAlert>
    {children}
  </>;
  if (!url) return <LoadingStatus label={tr("postman-opening-pdf")} />;
  return <PdfViewer url={url} title={tr("postman-pdf")} allowOutput className="h-[60dvh] w-full @5xl:h-auto @5xl:min-h-0 @5xl:flex-1" />;
}
