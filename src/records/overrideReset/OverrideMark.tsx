import type { MouseEvent } from "react";
import { Pencil, PencilLine, RotateCcw } from "lucide-react";
import { translate as tr } from "@/i18n";
import { resetActionTitle, type OverrideResetReview } from "./overrideReset";

// Pressing a mark leaves the caret in the open field editor, and the keyboard up on touch screens.
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Says at the right end of a value that it was set by hand, with the button that gives it up. */
export function OverrideMark({ review, active, busy, onReset }: {
  review: OverrideResetReview;
  active: boolean;
  busy: boolean;
  /** Absent when the value may not be reset here. */
  onReset?: () => void;
}) {
  const label = tr("record-script-override");
  const title = review.after ? tr("record-script-override-detail", { expected: review.after.text, actual: review.before.text }) : label;
  const resetTitle = resetActionTitle(review);
  return (
    <span className="record-override">
      <span className="record-override-state" role="img" aria-label={label} title={title}>
        <Pencil className="size-3.5 shrink-0" aria-hidden />
        <span>{label}</span>
      </span>
      {onReset && (
        <button
          type="button"
          className="record-override-button record-override-reset record-field-touch"
          tabIndex={active ? undefined : -1}
          disabled={busy}
          aria-label={`${resetTitle} · ${review.name}`}
          title={resetTitle}
          onMouseDown={keepFocus}
          onClick={(event) => {
            event.stopPropagation();
            onReset();
          }}
        >
          <RotateCcw className="size-3.5 shrink-0" aria-hidden />
        </button>
      )}
    </span>
  );
}

/** Says at the right end of an automatic value that it may be set by hand. */
export function OverridableMark() {
  const label = tr("record-script-overridable");
  return (
    <span className="record-override">
      <span className="record-override-state" data-available="true" role="img" aria-label={label} title={label}>
        <Pencil className="size-3.5 shrink-0" aria-hidden />
      </span>
    </span>
  );
}

/** Keeps the value the program filled in as a manual one, offered while the field is edited. */
export function KeepManualMark({ busy, onKeep }: { busy: boolean; onKeep: () => void }) {
  const label = tr("record-keep-manual");
  return (
    <span className="record-override">
      <button
        type="button"
        className="record-override-button record-field-touch"
        disabled={busy}
        aria-label={label}
        title={label}
        onMouseDown={keepFocus}
        onClick={(event) => {
          event.stopPropagation();
          onKeep();
        }}
      >
        <PencilLine className="size-3.5 shrink-0" aria-hidden />
        <span>{tr("record-keep-manual-short")}</span>
      </button>
    </span>
  );
}
