import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateRefusal, useTranslation } from "@/i18n";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { moduleScope } from "@/modules/shared/modules";
import { ErrorAlert, FeedbackAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { PageLayout } from "@/shared/layout/PageLayout";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils/utils";
import { ProfileSelector } from "@/workspace/ProfileSelector";
import { useWorkspace } from "@/workspace/store";
import { useModuleConfiguration } from "@/workspace/useModuleConfiguration";
import { usePageWay } from "@/workspace/way/usePageWay";
import { AnswersSection } from "../../answers/AnswerHistory";
import { ApproveInvoice } from "../../answers/ApproveInvoice";
import type { Deciding } from "../../answers/decisions";
import { Status, wordsOf, type Finding } from "../../answers/model";
import { Act, cameThroughPeppol, mayApproveAgain, maySend, offers } from "../../answers/offers";
import { outcomeText } from "../../answers/outcome";
import { RejectInvoice } from "../../answers/RejectInvoice";
import { useAnswers } from "../../answers/useAnswers";
import { useInvoiceFacts } from "../../answers/useInvoiceFacts";
import { einvoicingApi, type ReceivedDocument } from "../../api";
import { showReceived, useInvoiceScope } from "../../EinvoicingPage";
import { ProviderApproval } from "../../postman/model";
import { checklistApi } from "../checklist/api";
import { ChecklistPanel } from "../checklist/ChecklistPanel";
import type { Checklist, Item } from "../checklist/model";
import { createdText, itemState, openItems, State, stillUntold, wentThrough, withReasons } from "../checklist/state";
import { useChecklist, type ChecklistOf } from "../checklist/useChecklist";
import { nextUnfinished } from "../inbox";
import { MappingButton } from "../mapping/MappingButton";
import { decisionOf, invoiceRoute } from "../state";
import { invoiceWay } from "../way";
import { DecisionCard } from "./DecisionCard";
import { InvoiceHeader } from "./InvoiceHeader";
import { InvoiceSide } from "./InvoiceSide";
import { NotReceived } from "./NotReceived";
import { forgetPlace, leavePlace, placeOn } from "./place";
import { SaveFiles } from "./SaveFiles";
import { Steps } from "./Steps";
import { SupportDetails } from "./SupportDetails";
import { forgetUntold, keepUntold, useUntold } from "./untold";
import { useOriginal, type Target } from "./useOriginal";

type Scope = NonNullable<ReturnType<typeof useInvoiceScope>>;
const dialogs = { [Act.Approve]: ApproveInvoice, [Act.Reject]: RejectInvoice };

/** One received invoice beside the list of what of it is in the person's own tables. Records are changed on their own page only. */
export default function InvoicePage() {
  useTranslation();
  const page = useInvoiceScope();
  if (!page) return <PageLayout><LoadingStatus label={tr("common-loading")} /></PageLayout>;
  return <InvoiceScope key={page.scope} {...page} />;
}

function InvoiceScope({ scope, profile, enabled }: Scope) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const target = { channel: params.get("channel") ?? "", id: params.get("id") ?? "" };
  const modules = useModuleConfiguration(moduleScope(profile));
  const read = useAuth(state => permitsTable(state.permissions, profile, "e_inbox", "read"));
  const finished = useRef(false);
  useEffect(() => showReceived(scope), [scope]);
  function back() {
    finished.current = true;
    navigate("/einvoicing");
  }
  const off = !enabled || moduleUnavailable(modules, "einvoicing");
  return <PageLayout>
    {off || !read ? <>
      <Button variant="outline" size="sm" onClick={back}><ArrowLeft />{tr("received-page-back")}</Button>
      {off ? <ModuleNotice state={modules} module="einvoicing" unavailable={!enabled} /> : <FeedbackAlert>{tr("postman-no-access")}</FeedbackAlert>}
    </> : <Invoice key={JSON.stringify(target)} profile={profile} target={target} back={back} finished={finished} />}
  </PageLayout>;
}

/** Keeps the page as the person left it for a record. `finished` says that they went back to the list instead. */
function usePlace(key: string, kept: ReturnType<typeof placeOn>, checklist: Checklist | null | undefined, finished: RefObject<boolean>) {
  const root = useRef<HTMLDivElement>(null);
  const now = useRef({ top: kept?.top ?? 0, checklist });
  now.current.checklist = checklist;
  useLayoutEffect(() => {
    const viewport = root.current?.closest("[data-slot=page-viewport]");
    if (kept) viewport?.scrollTo({ top: kept.top });
    const follow = () => { now.current.top = viewport?.scrollTop ?? 0; };
    viewport?.addEventListener("scroll", follow, { passive: true });
    return () => {
      viewport?.removeEventListener("scroll", follow);
      if (finished.current) forgetPlace();
      else leavePlace({ key, top: now.current.top, checklist: now.current.checklist ?? undefined });
    };
  }, []);
  return root;
}

function Invoice({ profile, target: { channel, id }, back, finished }: { profile: string; target: Target; back: () => void; finished: RefObject<boolean> }) {
  // The shared profile is no year.
  const year = useWorkspace(state => state.selectedProfile === profile ? "" : state.selectedProfile);
  const target = useMemo(() => ({ profile_name: profile, channel, id, year }), [profile, channel, id, year]);
  const key = JSON.stringify([profile, channel, id]);
  const [kept] = useState(() => placeOn(key));
  const list = useChecklist(target, kept?.checklist);
  const { checklist, error, load } = list;
  const root = usePlace(key, kept, checklist, finished);
  return <div ref={root} className="@container grid min-w-0 grid-cols-1 gap-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button variant="outline" size="sm" onClick={back}><ArrowLeft />{tr("received-page-back")}</Button>
      {checklist && <div className="flex flex-wrap items-center gap-2">
        <MappingButton year={year} channel={channel} document={id} />
        <SaveFiles profile={profile} item={checklist.document} />
      </div>}
    </div>
    {error && <ErrorAlert>{error}<RefreshButton onRefresh={load} /></ErrorAlert>}
    {checklist ? <Received profile={profile} year={year} list={list} checklist={checklist} back={back} />
      : checklist === null ? <FeedbackAlert tone="warning">{tr("received-page-missing")}</FeedbackAlert>
      : !error && <LoadingStatus label={tr("common-loading")} />}
  </div>;
}

/** The next invoice with something open. `null` when there is none, undefined until it is known. */
function useNext(profile: string, year: string, { channel, id }: Target, wanted: boolean) {
  const [next, setNext] = useState<ReceivedDocument | null>();
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    void nextUnfinished(profile, year, { channel, id }).then(found => { if (active) setNext(found ?? null); }, () => { if (active) setNext(null); });
    return () => { active = false; };
  }, [profile, year, channel, id, wanted]);
  return wanted ? next : undefined;
}

const messageKey = ({ answer_summary }: ReceivedDocument) => JSON.stringify(answer_summary?.latest ?? null);

function Received({ profile, year, list, checklist, back }: { profile: string; year: string; list: ChecklistOf; checklist: Checklist; back: () => void }) {
  const navigate = useNavigate();
  const mayWork = useAuth(state => permitsTable(state.permissions, profile, "e_inbox", "import"));
  const { document: item } = checklist;
  const { language } = useTranslation();
  usePageWay(useMemo(() => invoiceWay(item), [item, language]));
  // What the program left open the last time it was asked, and in which year. `answer` is what it said then.
  const [tried, setTried] = useState<{ year: string; answer: Item[]; left: Item[] }>();
  useEffect(() => setTried(tried => tried && tried.answer !== checklist.items ? { ...tried, left: stillUntold(tried.left, checklist.items) } : tried), [checklist.items]);
  const left = tried?.year === year ? tried.left : [];
  const items = withReasons(checklist.items, left);
  const arrived = !item.not_fetched;
  const original = useOriginal(profile, item, arrived);
  const [act, setAct] = useState<Act>();
  const facts = useInvoiceFacts(profile, item, original, act === Act.Approve);
  const again = mayApproveAgain(item, facts.account);
  const answers = useAnswers(profile, item, view => {
    if (JSON.stringify(view.summary) !== JSON.stringify(item.answer_summary)) void list.load();
  });
  // Once the supplier heard something else there is nothing to repeat.
  const untold = useUntold(item) && cameThroughPeppol(item, answers.view) && maySend(item, answers.view, Status.Accepted);
  const open = openItems(items).length;
  const decided = decisionOf(item) !== ProviderApproval.Unspecified;
  const next = useNext(profile, year, item, decided);
  const [said, setSaid] = useState("");
  // What was said about a message is over once the postman told more about it.
  const [saidAbout, setSaidAbout] = useState<string>();
  const lastMessage = messageKey(item);
  const [problem, setProblem] = useState("");
  const [failed, setFailed] = useState("");
  const Dialog = act && dialogs[act];

  const [nothing, setNothing] = useState(false);
  function say(text: string, about?: string) {
    setSaid(text);
    setSaidAbout(about);
    setNothing(false);
  }
  function start(work: () => Promise<unknown>, fail: (reason: string) => void) {
    say(""); setProblem(""); setFailed("");
    void work().catch(cause => fail(translateRefusal(cause)));
  }
  /** A message leaves what changed since the approval as it is. So an approval that settles it goes first and the message after it. */
  async function decide({ tellSupplier, ...request }: Deciding) {
    if (!tellSupplier || request.approval !== ProviderApproval.Approved || !item.checklist?.changed_since_decision) return save({ tellSupplier, ...request });
    await save({ ...request, tellSupplier: null });
    // The dialog stays open with this, and its button sends only the message then.
    await save({ approval: request.approval, note: "", tellSupplier, verifiedIbans: [] }).catch(cause => {
      keepUntold(list.current()?.document ?? item);
      throw new Error(tr("answer-approved-untold", { ...wordsOf(item), reason: translateRefusal(cause) }));
    });
  }
  async function save(request: Deciding) {
    const before = list.current()?.document.checklist;
    try {
      if (!await list.change(target => checklistApi.decide(target, { ...request, withOpenItems: open > 0 }), checklist => checklist)) throw new Error(tr("error-server-conflict"));
    } catch (cause) {
      // The answer of the server can be lost although the decision was saved.
      if (!wentThrough(request.approval, before, list.current()?.document.checklist)) throw cause;
    }
    forgetUntold(item);
  }
  const createMissing = () => start(async () => {
    const result = await list.change(checklistApi.createMissing, ({ checklist }) => checklist).catch(cause => {
      // Only the answer got lost. The ticks say what was written.
      if (openItems(list.current()?.items ?? items).length < open) return undefined;
      throw cause;
    });
    if (!result) return;
    const left = openItems(result.checklist.items);
    setTried({ year, answer: result.checklist.items, left });
    say(result.created.length ? tr("checklist-created", { tables: createdText(result.created, year) }) : tr(left.length < open ? "checklist-linked-only" : "checklist-created-none"));
    setNothing(!result.created.length && left.length >= open);
  }, setProblem);
  // iPoštár can find a changed account late. Nobody waits for this look and nobody has to know when it fails.
  const recheck = () => void einvoicingApi.recheck({ profile_name: profile, channel: item.channel, id: item.id }).then(list.warn, () => {});
  async function find(finding: Finding) {
    say("");
    const outcome = await answers.record(finding);
    if (outcome) say(outcomeText(outcome, wordsOf(item)));
  }

  const column = useRef<HTMLDivElement>(null);
  const showOpen = () => column.current?.querySelector("[data-open-item]")?.scrollIntoView({ block: "center", behavior: "smooth" });

  return <>
    <InvoiceHeader profile={profile} item={item} facts={facts}><Steps item={item} year={year} done={items.length - open} total={items.length} /></InvoiceHeader>
    <div className={cn("grid min-w-0 grid-cols-1 gap-6", arrived && "@5xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]")}>
      {arrived && <div className="min-w-0 @5xl:sticky @5xl:top-0 @5xl:h-[calc(var(--visual-viewport-height,100dvh)-6rem)] @5xl:self-start">
        <InvoiceSide profile={profile} item={item} original={original} />
      </div>}
      {/* In a narrow window the list stands first, because it is what the person came for. */}
      <div ref={column} className="order-first grid min-w-0 grid-cols-1 content-start gap-4 @5xl:order-none">
        <NotReceived item={item} reason={checklist.unavailable} mayWork={mayWork} busy={list.busy} failed={failed}
          again={() => start(() => list.change(() => einvoicingApi.importAgain({ profile_name: profile, channel: item.channel, id: item.id }), () => undefined), setFailed)} />
        {!year ? <FeedbackAlert descriptionClassName="grid justify-items-start gap-2"><p>{tr("received-page-no-year")}</p><ProfileSelector /></FeedbackAlert>
          : items.length ? <ChecklistPanel list={list} checklist={{ ...checklist, items }} year={year} mayWork={mayWork} />
          : !checklist.unavailable && item.record_id && <FeedbackAlert>{tr("received-page-no-links", { year })}</FeedbackAlert>}
        <DecisionCard item={item} open={open} total={items.length} marked={items.some(item => itemState(item) === State.NotNeeded)} busy={list.busy} showOpen={showOpen} said={saidAbout === undefined || saidAbout === lastMessage ? said : ""} nothing={nothing} problem={problem}
          acts={mayWork ? offers(item, answers.view, untold || !!facts.details?.asksResponse, again) : []} untold={untold} again={again} choose={act => { say(""); setProblem(""); setAct(act); if (act === Act.Approve) recheck(); }}
          createMissing={mayWork && checklist.can_create_missing ? createMissing : undefined}
          next={next === undefined ? undefined : next ? { label: tr("received-page-next"), go: () => navigate(invoiceRoute(next), { replace: true }) } : { label: tr("received-page-back"), go: back }} />
        <AnswersSection item={item} answers={answers} facts={facts} mayAnswer={mayWork} record={find} />
        <SupportDetails profile={profile} item={item} />
      </div>
    </div>
    {Dialog && <Dialog key={act} {...{ profile, item, facts, open, decide }} view={answers.view}
      done={text => { say(text, messageKey(list.current()?.document ?? item)); setAct(undefined); }} onClose={() => setAct(undefined)} />}
  </>;
}
