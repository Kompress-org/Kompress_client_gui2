import type { ReactNode } from "react";
import { translate as tr } from "@/i18n";
import { keysFor } from "@/shared/keybindings/keybindings";
import { resetActionLabel, type OverrideResetTarget } from "@/records/overrideReset/overrideReset";
import type { RecordCommand } from "@/records/components/RecordCommandBar";
import type { ActiveRecordFilter, FieldView, FilterSlot, RecordViewMode } from "@/records/lib/recordEditorHelpers";
import type { FormStateShape } from "@/records/lib/state";

export type BuildRecordCommandsArgs = {
  viewMode: RecordViewMode;
  gridDirty: boolean;
  dirty: boolean;
  userDirty: boolean;
  filterDirty: boolean;
  editing: boolean;
  busy: boolean;
  isPhone: boolean;
  conflictReady: boolean;
  recordId: string;
  form: FormStateShape | null;
  filterEntry: FilterSlot[] | null;
  recordFilter: ActiveRecordFilter | null;
  recordAccess: { canInsert: boolean; canUpdate: boolean; canDelete: boolean };
  editedElsewhere?: boolean;
  previousRecordDisabled: boolean;
  nextRecordDisabled: boolean;
  hasVersions: boolean;
  linkReview: readonly { notify: boolean }[];
  hasSidePanel: boolean;
  panelOpen: boolean;
  activeField: FieldView | undefined;
  /** What the active field returns to when its manual value is reset, or null when it has none to reset. */
  activeOverride: OverrideResetTarget | null;
  refreshIcon: ReactNode;
  newIcon: ReactNode;
  actions: {
    onFind: () => void;
    onFindTables: () => void;
    onPrint: () => void;
    onNextTab: () => void;
    onPreviousTab: () => void;
    onCloseTab: () => void;
    onSwitchToForm: () => void;
    onSwitchToGrid: () => void;
    onSubmitFilter: () => void;
    onCancelFilter: () => void;
    onMoveFilter: (direction: -1 | 1) => void;
    onEdit: () => void;
    onRefresh: () => void;
    onDone: () => void;
    onSave: () => void;
    onSaveNext: () => void;
    onDiscard: () => void;
    onDiscardPrevious: () => void;
    onResetOverride: (view: FieldView) => void;
    onNew: () => void;
    onToggleFilter: () => void;
    onGoToDefinition: (view: FieldView) => void;
    onPrevious: () => void;
    onNext: () => void;
    onFirst: () => void;
    onLast: () => void;
    onMoveField: (direction: -1 | 1) => void;
    onShowVersions: () => void;
    onReviewLinks: () => void;
    onTogglePanel: () => void;
    onDelete: () => void;
  };
};

export function buildRecordCommands(args: BuildRecordCommandsArgs): RecordCommand[] {
  const {
    viewMode, gridDirty, dirty, userDirty, filterDirty, editing, busy, isPhone,
    conflictReady, recordId, form, filterEntry, recordFilter,
    recordAccess, previousRecordDisabled, nextRecordDisabled,
    hasVersions, linkReview, hasSidePanel, panelOpen, activeField, activeOverride, refreshIcon, newIcon, actions,
  } = args;

  const hasUnsaved = viewMode === "grid" ? gridDirty : dirty;
  const unsavedBlock = hasUnsaved ? tr("msg-unsaved-changes-save-or-discard-first") : undefined;
  const working = busy ? tr("gui-working") : undefined;
  const editingBlock = unsavedBlock ?? (editing ? tr("record-finish-editing-first") : undefined);
  const findBlocked = viewMode === "grid" ? unsavedBlock : (dirty && !form?.hasUnsavedChanges ? unsavedBlock : undefined);
  const findTables: RecordCommand = { id: "findTables", label: tr("record-search-tables"), keys: keysFor("picker_toggle"), group: "navigate", run: actions.onFindTables };
  const find: RecordCommand = { id: "find", label: tr("record-command-find"), keys: keysFor("picker_toggle_current"), inBar: !editing && !hasUnsaved, blocked: findBlocked, group: "navigate", run: actions.onFind };
  // The typed :print, :bn, :bp and :bc, listed so they need not be known by heart.
  const appCommands: RecordCommand[] = [
    { id: "print", label: tr("msg-print"), group: "record", run: actions.onPrint },
    { id: "nextTab", label: tr("keybindings-action-next-buffer"), keys: keysFor("next_buffer"), group: "tabs", run: actions.onNextTab },
    { id: "previousTab", label: tr("keybindings-action-previous-buffer"), keys: keysFor("previous_buffer"), group: "tabs", run: actions.onPreviousTab },
    { id: "closeTab", label: tr("keybindings-action-close-buffer"), keys: keysFor("close_buffer"), group: "tabs", run: actions.onCloseTab },
  ];
  if (viewMode === "grid") {
    return [find, findTables, { id: "view", label: tr("record-view-form"), keys: keysFor("toggle_grid_view"), inBar: true, group: "view",
      run: actions.onSwitchToForm }, ...appCommands];
  }
  if (!form) return [find, findTables, ...appCommands];
  if (filterEntry) return [
    { id: "applyFilter", label: isPhone ? tr("record-filter-on") : tr("common-save"), keys: keysFor("save"), inBar: true, primary: isPhone, blocked: working, run: actions.onSubmitFilter },
    { id: "cancelFilter", label: tr("common-cancel"), keys: keysFor("cancel_form_search"), inBar: true, run: actions.onCancelFilter },
    ...(isPhone ? [
      { id: "previousField", label: tr("keybindings-action-move-up"), group: "navigate" as const, blocked: working, run: () => actions.onMoveFilter(-1) },
      { id: "nextField", label: tr("keybindings-action-move-down"), group: "navigate" as const, blocked: working, run: () => actions.onMoveFilter(1) },
    ] : []),
  ];
  const otherEditor = args.editedElsewhere ? tr("record-pane-editing-elsewhere") : undefined;
  const writeBlock = working ?? otherEditor ?? (form.id ? (!recordAccess.canUpdate ? tr("record-permission-update-required") : undefined) : (!recordAccess.canInsert ? tr("record-permission-insert-required") : undefined));
  const nothingToSave = !dirty ? tr("record-nothing-changed") : undefined;
  const noRow = !recordId ? tr("record-no-saved-row") : undefined;
  // Leaving the row keeps its edits as a draft; edits only the pricing tools hold cannot be kept.
  const leaveBlock = dirty && !form.hasUnsavedChanges ? tr("msg-unsaved-changes-save-or-discard-first") : undefined;
  const noRows = (recordFilter ? form.totalCount === 0 : !form.id && form.totalCount === 0) ? tr("record-no-rows") : undefined;
  const edgeBlock = working ?? leaveBlock ?? noRows;
  const newBlock = working ?? (!recordAccess.canInsert ? tr("record-permission-insert-required") : undefined)
    ?? (!form.id && form.hasUnsavedChanges ? tr("msg-unsaved-changes-save-or-discard-first") : undefined) ?? leaveBlock ?? (editing ? tr("record-finish-editing-first") : undefined);
  const fieldSteps: RecordCommand[] = editing ? [
    { id: "previousField", label: tr("keybindings-action-move-up"), group: "navigate", blocked: working, run: () => actions.onMoveField(-1) },
    { id: "nextField", label: tr("keybindings-action-move-down"), group: "navigate", blocked: working, run: () => actions.onMoveField(1) },
  ] : [];
  return [
    { id: "edit", label: tr("gui-edit"), keys: keysFor("enter_edit_mode_before"), inBar: !editing, primary: !dirty, blocked: writeBlock, group: "record", run: actions.onEdit },
    { id: "refresh", label: tr("common-refresh"), keys: keysFor("refresh"), icon: refreshIcon, inBar: !editing && !dirty, blocked: working ?? editingBlock, group: "record", run: actions.onRefresh },
    { id: "done", label: tr("record-command-done"), keys: keysFor("exit"), inBar: editing, group: "record", run: actions.onDone },
    { id: "save", label: conflictReady ? tr("gui-retry-save") : tr("common-save"), keys: keysFor("save"), inBar: editing || dirty, primary: editing || dirty, blocked: writeBlock ?? nothingToSave, group: "record", run: actions.onSave },
    { id: "saveNext", label: tr("gui-save-next"), keys: editing ? undefined : keysFor("save_and_next_entry"), inBar: dirty, blocked: writeBlock ?? nothingToSave, group: "record", run: actions.onSaveNext },
    { id: "discard", label: tr("common-discard"), keys: editing ? undefined : keysFor("revert"), inBar: dirty && !editing, blocked: working, group: "record", run: actions.onDiscard },
    { id: "discardPrevious", label: tr("keybindings-action-revert-and-previous-entry"), keys: editing ? undefined : keysFor("revert_and_previous_entry"), blocked: working, group: "record", run: actions.onDiscardPrevious },
    ...(activeField && activeOverride ? [{ id: "resetOverride", label: `${resetActionLabel(activeOverride)} · ${activeField.def.originalDisplayName}`,
      blocked: writeBlock, group: "record" as const, run: () => actions.onResetOverride(activeField) }] : []),
    // One tap away on phones in read mode; the wide bar stays as it was.
    { id: "new", label: tr("record-command-new"), icon: newIcon, inBar: isPhone && !editing && !dirty && recordAccess.canInsert,
      blocked: newBlock, group: "record", run: actions.onNew },
    ...(hasVersions ? [{ id: "versions", label: tr("version-history"), blocked: working, group: "record" as const, run: actions.onShowVersions }] : []),
    ...(hasVersions && linkReview.some(link => !link.notify)
      ? [{ id: "reviewLinks", label: tr("record-review-links"), group: "record" as const, run: actions.onReviewLinks }] : []),
    find,
    findTables,
    { id: "filter", label: recordFilter || form.activeFilter ? tr("record-filter-off") : tr("record-filter-on"), keys: keysFor("toggle_filter"),
      blocked: working ?? (filterDirty ? tr("msg-unsaved-changes-save-or-discard-first") : undefined), group: "view", run: actions.onToggleFilter },
    { id: "definition", label: tr("keybindings-action-go-to-definition"), keys: keysFor("go_to_definition"), group: "navigate", run: () => { if (activeField) actions.onGoToDefinition(activeField); } },
    { id: "view", label: tr("record-view-grid"), keys: keysFor("toggle_grid_view"), inBar: !editing && !userDirty, blocked: working ?? (userDirty ? tr("msg-unsaved-changes-save-or-discard-first") : undefined), group: "view", run: actions.onSwitchToGrid },
    { id: "previous", label: tr("record-command-previous"), keys: keysFor("previous_entry"), blocked: previousRecordDisabled ? (working ?? tr("record-no-previous-row")) : undefined, group: "navigate", run: actions.onPrevious },
    { id: "next", label: tr("record-command-next"), keys: keysFor("next_entry"), blocked: nextRecordDisabled ? (working ?? tr("record-last-row")) : undefined, group: "navigate", run: actions.onNext },
    { id: "first", label: tr("record-command-first"), group: "navigate",
      blocked: edgeBlock ?? (recordFilter && form.id && form.currentPosition === 1 ? tr("record-no-previous-row") : undefined), run: actions.onFirst },
    { id: "last", label: tr("record-command-last"), group: "navigate",
      blocked: edgeBlock ?? (recordFilter && form.id && form.currentPosition === form.totalCount ? tr("record-last-row") : undefined), run: actions.onLast },
    ...fieldSteps,
    ...(hasSidePanel ? [{ id: "panel", label: panelOpen ? tr("record-panel-hide") : tr("record-panel-show"), keys: keysFor("record_panel"), group: "view" as const, run: actions.onTogglePanel }] : []),
    { id: "delete", label: tr("td-tab-delete"), blocked: working ?? noRow ?? otherEditor ?? (!recordAccess.canDelete ? tr("record-permission-delete-required") : undefined) ?? (dirty ? tr("msg-save-or-discard-the-draft-before-deleting-this-record") : undefined) ?? editingBlock, group: "danger" as const, run: actions.onDelete },
    ...appCommands,
  ];
}
