import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { translate as tr, translateError } from "@/i18n";
import { recordsApi } from "@/records/api";
import { useRecordFormatting } from "@/records/useRecordFormatting";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { historyPreviewValue, savedChildPreview, type HistoryPreviewField, type HistoryPreviewPayload, type SavedChild, type SavedChildGroup } from "./historyPreview";

type ChildTarget = SavedChild & { table: string };
type Preview = { target: ChildTarget } & (
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "data"; payload: HistoryPreviewPayload }
);

export async function fetchSavedRecord(profile: string, target: ChildTarget) {
  const response = await recordsApi.getRecordVersion(profile, target.table, target.id, target.version);
  return savedChildPreview(response, target);
}

export function SnapshotFields({ profile, table, payload, renderField }: {
  profile: string; table: string; payload: HistoryPreviewPayload;
  renderField?: (field: HistoryPreviewField, linkTarget?: string | null) => ReactNode;
}) {
  const formatting = useRecordFormatting(profile);
  if (!payload.fields.length) return <p className="text-muted-foreground">{tr("gui-saved-version-no-business-fields")}</p>;
  return (
    <dl className="divide-y">
      {payload.fields.map((field) => (
        <div key={field.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2 py-1 [overflow-wrap:anywhere]">
          <dt className="text-muted-foreground">{field.name}</dt>
          <dd className="whitespace-pre-wrap font-medium">
            {renderField?.(field, formatting.definition(table, field.name)?.link_target)
              ?? formatting.field(table, field.name, historyPreviewValue(field.value))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type SavedChildrenHandle = { showGroup: (reference: { table: string; column: string }) => void };

export function ChildGroups({ groups, onOpen, ref }: {
  groups: SavedChildGroup[] | null; onOpen: (target: ChildTarget) => void;
  ref?: Ref<SavedChildrenHandle>;
}) {
  const sections = useRef(new Map<SavedChildGroup, HTMLDetailsElement>());
  useImperativeHandle(ref, (): SavedChildrenHandle => ({
    showGroup({ table, column }) {
      const group = groups?.find((item) => item.table === table && item.column === column);
      const section = group && sections.current.get(group);
      if (!section) return;
      section.open = true;
      section.querySelector("summary")?.focus();
      section.scrollIntoView({ block: "nearest" });
    },
  }), [groups]);
  // Most rows are leaves. An unknown reverse link is already shown as
  // unavailable in the form, so avoid an empty section on every preview.
  if (!groups?.length) return null;
  return (
    <section className="mt-3 min-w-0 space-y-1.5 border-t pt-2 text-xs">
      <h3 className="font-semibold">{tr("record-history-children")}</h3>
      {groups.map((group) => {
        const { table, column, rows } = group;
        return <details
          key={JSON.stringify([table, column])}
          className="rounded-md border bg-background"
          ref={(element) => {
            if (element) sections.current.set(group, element);
            else sections.current.delete(group);
          }}
        >
          <summary className="cursor-pointer px-2 py-2 font-medium [overflow-wrap:anywhere]">
            {column ? tr("record-history-children-via", { table, column }) : table} ({rows.length})
          </summary>
          {rows.length ? (
            <ul className="max-h-60 divide-y overflow-y-auto border-t">
              {rows.map((row, index) => (
                <li key={index}>
                  {row ? (
                    <button
                      type="button"
                      className="flex w-full cursor-pointer flex-wrap items-center gap-2 px-2 py-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      onClick={() => onOpen({ table, ...row })}
                    >
                      <span className="font-mono [overflow-wrap:anywhere]">#{row.id}</span>
                      <span className="font-mono text-muted-foreground">{tr("dynamic-v-version", { version: row.version })}</span>
                      <ChevronRight className="ml-auto size-4" aria-hidden="true" />
                    </button>
                  ) : <p className="p-2 text-destructive-text">{tr("gui-unavailable-invalid-id-or-version")}</p>}
                </li>
              ))}
            </ul>
          ) : <p className="px-2 pb-2 text-muted-foreground">{tr("record-history-children-empty")}</p>}
        </details>;
      })}
    </section>
  );
}

export function SavedChildren({ profile, groups, ref }: {
  profile: string; groups: SavedChildGroup[] | null; ref?: Ref<SavedChildrenHandle>;
}) {
  const [path, setPath] = useState<Preview[]>([]);
  const current = path.at(-1);
  if (!groups?.length) return null;

  async function openChild(target: ChildTarget) {
    const loading: Preview = { target, status: "loading" };
    setPath((previous) => [...previous, loading]);
    // Going back or closing the dialog retires this request, even if the same child is reopened.
    const finish = (step: Preview) => setPath((previous) => previous.at(-1) === loading
      ? [...previous.slice(0, -1), step] : previous);
    try {
      const payload = await fetchSavedRecord(profile, target);
      finish(payload
        ? { target, status: "data", payload }
        : { target, status: "error", message: tr("ui-saved-version-no-readable-payload") });
    } catch (cause) {
      finish({ target, status: "error", message: translateError(cause) });
    }
  }

  return (
    <>
      <ChildGroups groups={groups} onOpen={openChild} ref={ref} />
      <Dialog open={!!current} onOpenChange={(open) => { if (!open) setPath([]); }}>
        {current && (
          <DialogContent className="flex flex-col overflow-hidden sm:max-w-xl">
            <DialogHeader className="pr-6">
              <DialogTitle className="[overflow-wrap:anywhere]">
                {current.target.table} · #{current.target.id} · {tr("dynamic-v-version", { version: current.target.version })}
              </DialogTitle>
              <DialogDescription>{tr("gui-saved-version-read-only")}</DialogDescription>
            </DialogHeader>
            {path.map((step, index) => (
              <div key={index} hidden={step !== current} className="min-h-0 overflow-y-auto overscroll-contain text-sm">
                {step.status === "loading" && <p role="status">{tr("common-loading")}</p>}
                {step.status === "error" && <ErrorAlert>{tr("msg-preview-unavailable")} {step.message}</ErrorAlert>}
                {step.status === "data" && (
                  <>
                    <SnapshotFields profile={profile} table={step.target.table} payload={step.payload} />
                    <ChildGroups groups={step.payload.ownedChildren} onOpen={openChild} />
                  </>
                )}
              </div>
            ))}
            <Button type="button" className="self-start" size="sm" variant="outline" onClick={() => setPath((previous) => previous.slice(0, -1))}>
              <ArrowLeft /> {tr("common-back")}
            </Button>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
