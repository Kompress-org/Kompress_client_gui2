import { Link2, Plus, RotateCcw, SkipForward } from "lucide-react";
import { translate as tr } from "@/i18n";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Choice, RowState, type Answer, type Group, type ReviewRow } from "../api";
import { LinkedRecords } from "./LinkedRecords";
import { QuestionInput } from "./QuestionInput";
import { RecordButton } from "./RecordButton";
import { TargetRows } from "./TargetRows";
import { cellText, rowLabel } from "./values";

export function ReviewLine({ profile, group, row, answer, change, reopen }: {
  profile: string; group: Group; row: ReviewRow; answer: Answer; change: (answer: Answer) => void; reopen: () => void;
}) {
  const main = group.targets.find(target => target.key === group.main)!;
  const heading = group.label || main.label || main.table.name;

  function choose(choice: Choice) {
    if (choice === row.choice) return;
    change({ ...answer, choice, main_rows: [], accepted: [] });
  }

  return <Card className="@container min-w-0 gap-0 py-0">
    <h3 className="border-b px-4 py-2 font-semibold">{heading}</h3>
    <div className="grid min-w-0 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 space-y-3 rounded-b-xl bg-muted/40 p-4 @3xl:rounded-br-none">
        <h4 className="font-medium">{tr("connect-review-supplier")}</h4>
        <dl className="grid min-w-0 gap-x-3 gap-y-1 @sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {row.source.map(field => <div key={field.name} className="grid min-w-0 @sm:contents">
            <dt className="text-muted-foreground">{field.name}</dt>
            <dd className="whitespace-pre-wrap tabular-nums"><bdi>{cellText(field.value)}</bdi></dd>
          </div>)}
        </dl>
      </div>
      <div className="min-w-0 space-y-3 border-t p-4 @3xl:border-t-0 @3xl:border-l">
        <h4 className="font-medium">{tr("connect-review-ours")}</h4>
        {row.state === RowState.LeftOut ? <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{tr("connect-review-omitted")}</Badge>
          <Button size="sm" variant="outline" onClick={reopen}><RotateCcw />{tr("connect-review-reopen")}</Button>
        </div> : row.state === RowState.Linked ? <>
          <Badge variant="secondary">{tr("connect-review-taken")}</Badge>
          {!row.targets.length && group.link_back && <LinkedRecords profile={profile} link={group.link_back} source={row.source_row} />}
          {row.targets.map(target => {
            const definition = group.targets.find(item => item.key === target.key);
            return definition && target.row > 0 && <div key={JSON.stringify([target.key, target.row])} className="flex flex-wrap items-center gap-2">
              <span>{definition.label || definition.table.name}</span>
              <RecordButton profile={profile} table={definition.table} row={target.row} label={rowLabel(target.display, target.row)} />
            </div>;
          })}
        </> : <>
          <div className="flex flex-wrap gap-2" role="group" aria-label={heading}>
            {[
              { choice: Choice.Link, icon: Link2, label: tr("connect-review-link") },
              ...(main.can_create ? [{ choice: Choice.Create, icon: Plus, label: tr("connect-review-create") }] : []),
              ...(group.can_leave_out ? [{ choice: Choice.LeaveOut, icon: SkipForward, label: tr("connect-review-leave-out") }] : []),
            ].map(({ choice, icon: Icon, label }) => <Button key={choice} size="sm"
              variant={row.choice === choice ? "default" : "outline"} aria-pressed={row.choice === choice}
              onClick={() => choose(choice)}><Icon />{label}</Button>)}
          </div>
          {row.questions.length > 0 && <div className="grid min-w-0 gap-3 @3xl:grid-cols-2">
            {row.questions.map(question => <QuestionInput key={question.key} question={question} profile={profile}
              input={answer.inputs[question.key]}
              onChange={value => change({ ...answer, inputs: { ...answer.inputs, [question.key]: value } })} />)}
          </div>}
          {row.choice !== Choice.LeaveOut && group.targets.map(target => {
            const targets = row.targets.filter(item => item.key === target.key);
            if (!targets.length && target !== main) return null;
            return <TargetRows key={target.key} profile={profile} definition={target} targets={targets}
              main={target === main} multiple={target === main && !!group.each}
              answer={answer} change={change} />;
          })}
        </>}
      </div>
    </div>
  </Card>;
}
