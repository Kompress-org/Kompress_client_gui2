import { useEffect, useState } from "react";
import { useTranslation } from "@/i18n";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { registerUnsavedDiscardHandler } from "@/shared/utils/unsaved";
import type { CarryForward } from "../lib/accounting";
import { afterCarryWrite, carryEditorDirty, type CarryEditor, type CarryLine, type LineDraft, type LineSelection } from "../lib/carryForwardStreams";

export function useCarryEditor(profile: string, periodId: string, opening: CarryForward, lines: CarryLine[] | undefined,
  canEdit: boolean, busy: boolean) {
  const { t } = useTranslation();
  const [editor, select] = useState<CarryEditor>(null);
  const dirty = carryEditorDirty(editor);
  const reviewSwitch = useDraftAction([profile, periodId, opening, lines, editor, busy, canEdit]);
  useEffect(() => registerUnsavedDiscardHandler(() => {
    if (dirty) select(null);
  }), [dirty]);

  function switchEditor(next: CarryEditor) {
    if (busy || (next && !canEdit)) return;
    void reviewSwitch(dirty ? {
      title: t("accounting-mappings"), description: t("carry-discard-line", { profile }),
      confirmLabel: t("common-discard"), destructive: true,
    } : null, () => select(next));
  }

  function setEditing(next: LineSelection | null) {
    if (!next) return switchEditor(null);
    const draft: LineDraft = {
      ...next.draft,
      onDirty: (changed: boolean) => select(current => {
        if (!current || !("draft" in current) || current.draft !== draft || current.dirty === changed) return current;
        return { ...current, dirty: changed };
      }),
    };
    switchEditor({ ...next, draft, dirty: false });
  }

  const assigning = editor && "target" in editor ? editor : null;
  function setAssigning(next: { key: string; target: string } | null) {
    if (next && assigning?.key === next.key) {
      if (!busy && canEdit) select(current => current === assigning ? { ...assigning, target: next.target } : current);
      return;
    }
    switchEditor(next && { ...next, initial: next.target });
  }

  return {
    editing: editor && "draft" in editor ? editor : null,
    assigning, dirty, setEditing, setAssigning,
    finish: (result: "balance-sheet" | void) => {
      select(current => afterCarryWrite(current, editor, result));
    },
  };
}
