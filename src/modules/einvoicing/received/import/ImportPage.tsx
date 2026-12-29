import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, useTranslation } from "@/i18n";
import { ReviewDocument } from "@/modules/connect_tables/review/ReviewDocument";
import type { Receipt } from "@/modules/connect_tables/review/useDocuments";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { moduleScope } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { PageHeader } from "@/shared/layout/PageHeader";
import { PageHeaderRow, PageLayout } from "@/shared/layout/PageLayout";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { cn } from "@/shared/utils/utils";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { Act } from "../../answers/offers";
import { tablesOf } from "../../answers/ownTables";
import { useAnswers } from "../../answers/useAnswers";
import { useInvoiceFacts } from "../../answers/useInvoiceFacts";
import type { ReceivedDocument } from "../../api";
import { showReceived, useInvoiceScope } from "../../EinvoicingPage";
import { nextWaiting } from "../inbox";
import { importRoute, isImported, isRejected, waitsForApproval } from "../state";
import { useApproveToo, type Decision } from "./ApproveToo";
import { InvoiceActions } from "./InvoiceActions";
import { InvoiceHeader } from "./InvoiceHeader";
import { InvoiceSide } from "./InvoiceSide";
import { NotReady } from "./NotReady";
import { chosenReview, readiness, type Review } from "./readiness";
import { sourceName } from "./sourceNames";
import { SupportDetails } from "./SupportDetails";
import { useOriginal } from "./useOriginal";
import { useReceived, type Target } from "./useReceived";
import { useReviews } from "./useReviews";
import { Written } from "./Written";

type Scope = NonNullable<ReturnType<typeof useInvoiceScope>>;
type Choice = { name: string; choose: (name: string) => void };
/** What still runs, and whether the approval of the invoice is a part of it. */
type Writing = { approves: boolean };
type SetWriting = (writing?: Writing) => void;

/** One received invoice beside what it becomes in the person's own tables. */
export default function ReceivedImportPage() {
  useTranslation();
  const page = useInvoiceScope();
  if (!page) return <PageLayout><LoadingStatus label={tr("common-loading")} /></PageLayout>;
  return <ImportScope key={page.scope} {...page} />;
}

function ImportScope({ scope, profile, enabled }: Scope) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const target = { channel: params.get("channel") ?? "", id: params.get("id") ?? "" };
  const modules = useModuleConfiguration(moduleScope(profile));
  const read = useAuth(state => permitsTable(state.permissions, profile, "e_inbox", "read"));
  // Kept here, so the next invoice goes the same way.
  const [name, choose] = useState("");
  // The import finishes also without the page, only the approval that follows it is lost with it.
  const [writing, setWriting] = useState<Writing>();
  async function back() {
    if (!await confirmDiscardUnsavedChanges()) return;
    showReceived(scope);
    navigate("/einvoicing");
  }
  return <PageLayout>
    <PageHeaderRow data-dirty={!!writing || undefined} data-unsaved-description={tr("received-import-writing", { approves: writing?.approves ? "yes" : "no" })}>
      <PageHeader title={tr("received-import-title")} />
      <Button variant="outline" size="sm" disabled={!!writing} onClick={back}><ArrowLeft />{tr("received-import-back")}</Button>
    </PageHeaderRow>
    {!enabled || moduleUnavailable(modules, "einvoicing") ? <ModuleNotice state={modules} module="einvoicing" unavailable={!enabled} />
      : !read ? <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>
      : <InvoiceImport key={JSON.stringify(target)} profile={profile} target={target} asked={params.get("year") ?? ""} choice={{ name, choose }} back={back} setWriting={setWriting} />}
  </PageLayout>;
}

function InvoiceImport({ profile, target, asked, choice, back, setWriting }: {
  profile: string; target: Target; asked: string; choice: Choice; back: () => void; setWriting: SetWriting;
}) {
  const mayImport = useAuth(state => permitsTable(state.permissions, profile, "e_inbox", "import"));
  const selected = useWorkspace(state => state.selectedProfile);
  // The year of this one invoice, until another one is chosen for the whole program.
  const [own, setOwn] = useState({ year: asked, selected });
  const year = own.selected === selected && own.year || selected;
  const openYear = (year: string) => setOwn({ year, selected });
  const { item, error, failed, busy, retry, importAgain } = useReceived(profile, target);
  const { error: reviewError, retry: readReviews, ...setup } = useReviews(year, item?.record_id);
  const answers = useAnswers(profile, { ...target, answer_summary: item?.answer_summary }, view => {
    if (view.decision.approval !== item?.provider_approval || JSON.stringify(view.summary) !== JSON.stringify(item.answer_summary)) retry();
  });
  // Without it there is nothing to show beside the reason.
  const arrived = !!item && !item.not_fetched;
  const original = useOriginal(profile, target, arrived);
  // The review of this invoice asks the same tables, so what it read about them is not read again.
  const ownYear = year === profile ? "" : year;
  const { enabled, connections } = setup;
  const unread = connections ? undefined : reviewError;
  const tables = useMemo(() => tablesOf(ownYear, { enabled, connections, error: unread }), [ownYear, enabled, connections, unread]);
  const compared = useInvoiceFacts(profile, item, original, tables);
  const facts = { ...compared, retry() { compared.retry(); if (reviewError) readReviews(); } };
  const [act, setAct] = useState<Act>();
  const state = readiness({ item, year: !!ownYear, ...setup });
  // Until it is known, nothing is called overdue.
  const imported = state.kind === "loading" || state.kind === "taken" || state.kind === "ready" && state.reviews.some(isImported);
  return <div className="@container grid min-w-0 grid-cols-1 gap-4">
    {error && <ErrorAlert>{error}<RefreshButton onRefresh={retry} /></ErrorAlert>}
    {item && <InvoiceHeader profile={profile} item={item} imported={imported} view={answers.view} facts={facts} />}
    {arrived && <InvoiceActions {...{ profile, item, answers, facts, act, setAct }} mayAnswer={mayImport} />}
    <div className={cn("grid min-w-0 grid-cols-1 gap-6", arrived && "@5xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]")}>
      {arrived && <div className="min-w-0 @5xl:sticky @5xl:top-0 @5xl:h-[calc(var(--visual-viewport-height,100dvh)-6rem)] @5xl:self-start">
        <InvoiceSide profile={profile} item={item} original={original} />
      </div>}
      <div className="grid min-w-0 grid-cols-1 content-start gap-4">
        {year !== selected && <FeedbackAlert>{tr("received-import-other-year", { year, selected })}</FeedbackAlert>}
        {state.kind === "ready" ? <IntoTables key={year} year={year} openYear={openYear} item={item!} reviews={state.reviews} choice={choice} back={back} setWriting={setWriting}
          decision={{ mayAnswer: mayImport, answers, facts, open: () => setAct(Act.Approve) }} />
          : state.kind !== "loading" ? <NotReady obstacle={state} item={item ?? null} year={year} mayImport={mayImport} busy={busy} failed={failed}
            importAgain={importAgain} openYear={openYear} back={back} />
          : reviewError ? <ErrorAlert>{reviewError}<RefreshButton onRefresh={readReviews} /></ErrorAlert>
          : !error && <LoadingStatus label={tr("common-loading")} />}
      </div>
    </div>
    {item && <SupportDetails profile={profile} item={item} />}
  </div>;
}

/** The way to the next one that waits. */
function useNext({ channel, id }: Target, wanted: boolean) {
  const [next, setNext] = useState<string | null>();
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    void nextWaiting({ channel, id }).then(found => { if (active) setNext(found ? importRoute(found.item, found.year) : null); }, () => { if (active) setNext(null); });
    return () => { active = false; };
  }, [channel, id, wanted]);
  return next;
}

/** The review of Connect tables without its own list. The page around it already says which invoice this is. */
function IntoTables({ year, openYear, item, reviews, choice, decision, back, setWriting }: {
  year: string; openYear: (year: string) => void; item: ReceivedDocument; reviews: Review[]; choice: Choice; decision: Decision; back: () => void;
  setWriting: SetWriting;
}) {
  const navigate = useNavigate();
  const { connection, state } = chosenReview(reviews, choice.name);
  const [written, setWritten] = useState<{ connection: string; receipt: Receipt }>();
  const receipt = written?.connection === connection.name ? written.receipt : undefined;
  const done = !!receipt || state.kind === "done";
  const next = useNext(item, done);
  const [saving, setSaving] = useState(false);
  const approval = useApproveToo(item, decision, saving);
  const writing = saving || approval.running;
  const approves = approval.follows;
  useEffect(() => {
    setWriting(writing ? { approves } : undefined);
    return () => setWriting(undefined);
  }, [writing, approves]);

  return <>
    {!done && <div className="grid gap-1">
      <h2 className="text-lg font-semibold">{tr("received-import-into", { year })}</h2>
      <p className="text-sm text-muted-foreground">{tr("received-import-help")}</p>
    </div>}
    {reviews.length > 1 && <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {tr("received-import-way")}
      <Select value={connection.name} onValueChange={async name => {
        if (await confirmDiscardUnsavedChanges()) choice.choose(name);
      }}>
        <SelectTrigger aria-label={tr("received-import-way")} className="min-w-0 max-w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{reviews.map(({ connection: { name } }) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
      </Select>
    </div>}
    {approval.result}
    {done && <Written year={year} groups={connection.groups} receipt={receipt} records={state.kind === "done" ? state.records : []} next={approval.running ? undefined : next} back={back}
      openNext={route => navigate(route, { replace: true })} />}
    {!receipt && <ReviewDocument key={connection.name} profile={year} connection={connection} source={Number(item.record_id)} openYear={openYear} onSaving={setSaving}
      onAllowed={receipt => {
        // The next way that still waits must not take the place of the summary.
        choice.choose(connection.name);
        setWritten({ connection: connection.name, receipt });
        approval.imported();
      }}
      sourceName={column => sourceName(column, item.kind)}
      words={{ button: tr("received-import-write"), again: tr("received-import-write-again") }}
      notice={!done && waitsForApproval(item) && (approval.tick ?? <p className="flex items-start gap-2 text-sm font-medium text-warning-text">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{tr("received-import-not-approved")}</p>)}
      confirmAllow={warnings => {
        approval.allowing(warnings);
        return isRejected({ ...item, warnings: [...item.warnings, ...warnings] }) ? {
          title: tr("received-import-confirm-rejected"), description: tr("received-import-confirm-rejected-help"),
          confirmLabel: tr("received-import-write"), tone: "warning",
        } : null;
      }} />}
  </>;
}
