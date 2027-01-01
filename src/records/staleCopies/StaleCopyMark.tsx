import type { MouseEvent } from "react";
import { PencilLine, RefreshCw, TriangleAlert } from "lucide-react";
import { translate as tr } from "@/i18n";
import type { StaleCopyAction } from "./staleCopies";

// Pressing a mark leaves the caret in the open field editor, and the keyboard up on touch screens.
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Says that the source of a copied value has changed, and offers to take its value or to keep the old one by hand. */
export function StaleCopyMark({ name, saved, latest, active, busy, unsaved, onChoose }: {
  name: string;
  /** The values as they are shown, with their currency. */
  saved: string;
  latest: string;
  active: boolean;
  busy: boolean;
  /** The record has changes of its own, which have to be saved first. */
  unsaved: boolean;
  /** Absent when there is no room for the actions, or they are not possible here. */
  onChoose?: (action: StaleCopyAction) => void;
}) {
  const state = tr("stale-copy-changed", { latest });
  const action = (kind: StaleCopyAction, label: string, title: string, icon: typeof RefreshCw) => {
    const Icon = icon;
    return (
      <button
        type="button"
        className="record-override-button record-field-touch"
        tabIndex={active ? undefined : -1}
        disabled={busy || unsaved}
        aria-label={`${title} · ${name}`}
        title={title}
        onMouseDown={keepFocus}
        onClick={(event) => {
          event.stopPropagation();
          onChoose?.(kind);
        }}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span>{label}</span>
      </button>
    );
  };
  return (
    <span className="record-override" title={onChoose && unsaved ? tr("stale-copy-unsaved") : undefined}>
      <span className="record-override-state" role="img" aria-label={state} title={state}>
        <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
      </span>
      {onChoose && action("refresh", tr("gui-refresh"), tr("stale-copy-refresh-to", { latest }), RefreshCw)}
      {onChoose && action("keep_as_manual", tr("record-keep-manual"), tr("stale-copy-keep", { saved }), PencilLine)}
    </span>
  );
}
