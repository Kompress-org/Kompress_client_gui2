import { useId, useState } from "react";
import { Building2, ChevronDown, Link2, Plus, RotateCcw, SkipForward } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Button } from "@/shared/ui/button";
import { isUnit, unitText } from "@/modules/einvoicing/received/readable/units";
import { hasId, type Int64 } from "@/shared/utils/int64";
import { cn } from "@/shared/utils/utils";
import { CellState, Choice, RowState, type Answer, type Group, type ReviewRow } from "../api";
import type { Field } from "../setup/tables";
import { answerQuestion, sourceSummary } from "./answers";
import { LinkedRecords } from "./LinkedRecords";
import { QuestionInput } from "./QuestionInput";
import { RecordButton } from "./RecordButton";
import { groupHeading } from "./sourceState";
import { TargetRows } from "./TargetRows";
import { cellText, rowLabel } from "./values";

export function ReviewLine({ profile, group, row, answer, fields, number, problem, change, reopen }: {
  profile: string; group: Group; row: ReviewRow; answer: Answer; fields: Map<Int64, Field[]>;
  number?: number; problem?: string; change: (answer: Answer) => void; reopen: () => void;
}) {
  const choiceName = useId();
  const [details, setDetails] = useState(false);
  const main = group.targets.find(target => target.key === group.main)!;
  const heading = groupHeading(group, main);
  const { title, visible, rest, counted } = sourceSummary(group, row.source, isUnit);
  const waiting = row.state === RowState.Waiting;
  const choices = [
    { choice: Choice.Link, icon: Link2, label: tr("connect-review-link") },
    ...(main.can_create ? [{ choice: Choice.Create, icon: Plus, label: tr("connect-review-create") }] : []),
    ...(group.can_leave_out ? [{ choice: Choice.LeaveOut, icon: SkipForward, label: tr("connect-review-leave-out") }] : []),
  ];
  const showDetails = rest.length > 0 || row.targets.some(t => t.cells.some(c => c.state === CellState.Same));

  function choose(choice: Choice) {
    if (choice === (answer.choice || row.choice)) return;
    // Values typed before the choice belong to the new row.
    change({ ...answer, choice, main_rows: [], create: [], accepted: [], typed: choice === Choice.Create ? answer.typed : [] });
  }

  return <section className={cn("grid min-w-0 @2xl:grid-cols-[32%_minmax(0,1fr)]",
    problem && "shadow-[inset_3px_0_0_var(--linenr-selected)]")} data-review-line>
    <div className="flex min-w-0 items-start gap-3 p-3 @2xl:p-4">
      <span className="flex h-8 w-5 shrink-0 items-center justify-center font-medium text-muted-foreground tabular-nums">
        {number ?? <Building2 className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="flex min-h-8 items-center font-semibold"><bdi>{title ? cellText(title.value) : heading}</bdi></h3>
        <dl className="mt-1 grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1">
          {[...visible, ...(details ? rest : [])].map((field, i) => <div key={i} className="contents">
            <dt className="text-muted-foreground">{field.name}</dt>
            <dd className="whitespace-pre-wrap tabular-nums"><bdi>{cellText(field.value)}{field === counted?.count && ` ${unitText(cellText(counted.unit.value))}`}</bdi></dd>
          </div>)}
        </dl>
      </div>
    </div>
    <div className="min-w-0 space-y-2 px-3 pb-3 @2xl:border-l @2xl:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="font-semibold">{main.table.name}</strong>
        {waiting && choices.length > 1 && <div role="radiogroup" aria-label={heading}
          className="flex min-w-0 max-w-full flex-wrap gap-1 rounded-lg bg-bufferline p-[3px] text-bufferline-foreground">
          {choices.map(({ choice, icon: Icon, label }) => <label key={choice}
            className="relative flex min-h-7 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 font-medium has-checked:bg-bufferline-active has-checked:text-bufferline-active-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <input type="radio" name={choiceName} className="sr-only" checked={(answer.choice || row.choice) === choice}
              onChange={() => choose(choice)} />
            <Icon className="hidden size-4 shrink-0 @3xl:inline" />{label}
          </label>)}
        </div>}
        {showDetails && <Button size="sm" variant="ghost" className="ml-auto h-auto min-h-8 max-w-full whitespace-normal text-muted-foreground"
          aria-expanded={details} onClick={() => setDetails(!details)}>
          {tr("connect-review-details")}<ChevronDown className={details ? "rotate-180" : ""} />
        </Button>}
      </div>
      {row.state === RowState.LeftOut ? <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">{tr("connect-review-omitted")}</span>
        <Button size="sm" variant="outline" onClick={reopen}><RotateCcw />{tr("connect-review-reopen")}</Button>
      </div> : row.state === RowState.Linked ? <>
        <span className="text-muted-foreground">{tr("connect-review-taken")}</span>
        {!row.targets.length && group.link_back && <LinkedRecords profile={profile} link={group.link_back} source={row.source_row} />}
        {row.targets.map(target => {
          const definition = group.targets.find(item => item.key === target.key);
          return definition && hasId(target.row) && <div key={JSON.stringify([target.key, target.row])} className="flex flex-wrap items-center gap-2">
            <span>{definition.label || definition.table.name}</span>
            <RecordButton profile={profile} table={definition.table} row={target.row} label={rowLabel(target.display, target.row)} />
          </div>;
        })}
      </> : row.choice !== Choice.LeaveOut && <>
        {group.targets.map(target => {
          const targets = row.targets.filter(item => item.key === target.key);
          if (!targets.length && target !== main) return null;
          return <TargetRows key={target.key} profile={profile} definition={target} targets={targets}
            main={target === main} multiple={target === main && !!group.each} details={details}
            fields={fields.get(target.table.id) ?? []} questions={row.questions} answer={answer} change={change} />;
        })}
        {row.questions.length > 0 && <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
          {row.questions.map(question => {
            const pair = group.targets.flatMap(t => t.pairs).find(({ value: { kind } }) =>
              kind && "Ask" in kind && kind.Ask.key === question.key);
            const label = pair && pair.column.name !== question.label ? `${question.label} · ${pair.column.name}` : question.label;
            return <QuestionInput key={question.key} question={{ ...question, label }} profile={profile}
              input={answer.inputs[question.key]} onChange={value => change(answerQuestion(answer, question.key, value))} />;
          })}
        </div>}
      </>}
    </div>
  </section>;
}
