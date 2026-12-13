import { useMemo, useRef } from "react";
import { ArrowDown, ArrowUp, Eye, Plus, Trash2 } from "lucide-react";
import { translate as tr } from "@/i18n";
import { SteelEditor } from "@/scripts/components/SteelEditor";
import { requestInteractionDialog } from "@/shared/utils/confirmService";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { createInteractionSteelCompletionSource } from "./interactionSteelCompletions";
import {
  BUTTON_VARIANTS,
  DIALOG_TONES,
  type AfterSetFields,
  type ButtonContinuation,
  type ButtonContinuationKind,
  type ButtonVariant,
  type DialogButton,
  type DialogTone,
  type FieldAssignment,
  type FieldValueSource,
  type InteractionColumn,
  type InteractionDialog,
} from "./types";

const TONE_LABEL_KEY: Record<DialogTone, string> = {
  info: "interactions-tone-info",
  warning: "interactions-tone-warning",
  danger: "interactions-tone-danger",
};

const VARIANT_LABEL_KEY: Record<ButtonVariant, string> = {
  default: "interactions-variant-default",
  secondary: "interactions-variant-secondary",
  outline: "interactions-variant-outline",
  destructive: "interactions-variant-destructive",
};

const CONTINUATION_LABEL_KEY: Record<ButtonContinuationKind, string> = {
  proceed: "interactions-cont-proceed",
  cancel: "interactions-cont-cancel",
  set_fields: "interactions-cont-set-fields",
  open_dialog: "interactions-cont-open-dialog",
  steel: "interactions-cont-steel",
};

const NO_FOCUS = "__none__";

function defaultContinuation(
  kind: ButtonContinuationKind,
  columns: readonly InteractionColumn[],
  otherDialogIds: readonly string[],
): ButtonContinuation {
  switch (kind) {
    case "proceed":
      return { kind: "proceed" };
    case "cancel":
      return { kind: "cancel" };
    case "set_fields":
      return {
        kind: "set_fields",
        assignments: [{ column: columns[0]?.name ?? "", value: { kind: "literal", value: "" } }],
        next: "stay_on_form",
      };
    case "open_dialog":
      return { kind: "open_dialog", dialog_id: otherDialogIds[0] ?? "" };
    case "steel":
      return { kind: "steel", script: "(proceed)" };
  }
}

type DialogEditorProps = {
  dialog: InteractionDialog;
  tableName?: string;
  columns: readonly InteractionColumn[];
  allDialogIds: readonly string[];
  onChange: (next: InteractionDialog) => void;
  onRemove?: () => void;
};

export function DialogEditor({ dialog, tableName, columns, allDialogIds, onChange, onRemove }: DialogEditorProps) {
  const columnNames = columns.map((column) => column.name);
  const otherDialogIds = allDialogIds.filter((id) => id && id !== dialog.id);
  const steelColumns = useMemo(
    () => columns.map((column) => ({ name: column.name, type: column.field_type })),
    [columns],
  );
  const steelContextRef = useRef({ columns: columnNames, dialogIds: allDialogIds });
  steelContextRef.current = { columns: columnNames, dialogIds: allDialogIds };
  const interactionCompletions = useMemo(
    () => createInteractionSteelCompletionSource(() => steelContextRef.current),
    [],
  );

  function updateButton(index: number, patch: Partial<DialogButton>) {
    onChange({
      ...dialog,
      buttons: dialog.buttons.map((button, idx) => (idx === index ? { ...button, ...patch } : button)),
    });
  }

  function moveButton(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= dialog.buttons.length) return;
    const next = [...dialog.buttons];
    [next[index], next[target]] = [next[target], next[index]];
    onChange({ ...dialog, buttons: next });
  }

  function addButton() {
    const existing = new Set(dialog.buttons.map((button) => button.id));
    let n = dialog.buttons.length + 1;
    while (existing.has(`button-${n}`)) n += 1;
    onChange({
      ...dialog,
      buttons: [
        ...dialog.buttons,
        {
          id: `button-${n}`,
          label: tr("interactions-new-button-label"),
          variant: "outline",
          continuation: { kind: "cancel" },
        },
      ],
    });
  }

  function removeButton(index: number) {
    onChange({
      ...dialog,
      buttons: dialog.buttons.filter((_, idx) => idx !== index),
    });
  }

  function insertPlaceholder(column: string) {
    const token = `{${column}}`;
    onChange({
      ...dialog,
      body: dialog.body ? `${dialog.body} ${token}` : token,
    });
  }

  function previewDialog() {
    void requestInteractionDialog({
      title: dialog.title || tr("interactions-preview-untitled"),
      body: dialog.body,
      tone: dialog.tone,
      buttons: dialog.buttons.length > 0
        ? dialog.buttons.map((button) => ({ id: button.id, label: button.label || button.id, variant: button.variant }))
        : [{ id: "ok", label: "OK", variant: "default" }],
    });
  }

  return (
    <div className="space-y-4 rounded-md border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{tr("interactions-dialog-id")}</Label>
            <Input
              value={dialog.id}
              onChange={(event) => onChange({ ...dialog, id: event.target.value })}
              placeholder="zero-price"
              className="font-mono text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{tr("interactions-dialog-tone")}</Label>
            <Select
              value={dialog.tone}
              onValueChange={(tone) => onChange({ ...dialog, tone: tone as DialogTone })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIALOG_TONES.map((tone) => (
                  <SelectItem key={tone} value={tone}>{tr(TONE_LABEL_KEY[tone])}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex items-center gap-2 self-end">
          <Button type="button" size="sm" variant="outline" onClick={previewDialog}>
            <Eye className="mr-1.5 h-3.5 w-3.5" />
            {tr("interactions-preview")}
          </Button>
          {onRemove && (
            <Button type="button" size="sm" variant="ghost" onClick={onRemove} aria-label={tr("common-remove")}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>{tr("interactions-dialog-title")}</Label>
        <Input
          value={dialog.title}
          onChange={(event) => onChange({ ...dialog, title: event.target.value })}
          placeholder={tr("interactions-dialog-title-placeholder")}
        />
      </div>

      <div className="space-y-1.5">
        <Label>{tr("interactions-dialog-body")}</Label>
        <Textarea
          value={dialog.body}
          onChange={(event) => onChange({ ...dialog, body: event.target.value })}
          placeholder={tr("interactions-dialog-body-placeholder")}
          rows={3}
        />
        {columnNames.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs text-muted-foreground">{tr("interactions-insert-placeholder")}</span>
            {columnNames.map((name) => (
              <Button
                key={name}
                type="button"
                size="sm"
                variant="outline"
                className="h-6 px-2 font-mono text-xs"
                onClick={() => insertPlaceholder(name)}
              >
                {`{${name}}`}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <Label>{tr("interactions-buttons")}</Label>
          <Button type="button" size="sm" variant="outline" onClick={addButton}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            {tr("interactions-add-button")}
          </Button>
        </div>

        <div className="space-y-3">
          {dialog.buttons.map((button, index) => {
            const continuation = button.continuation;
            return (
              <div key={index} className="space-y-3 rounded-md border bg-muted/30 p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-36 flex-1 space-y-1">
                    <Label className="text-xs">{tr("interactions-button-label")}</Label>
                    <Input
                      value={button.label}
                      onChange={(event) => updateButton(index, { label: event.target.value })}
                    />
                  </div>
                  <div className="w-36 space-y-1">
                    <Label className="text-xs">{tr("interactions-button-id")}</Label>
                    <Input
                      value={button.id}
                      onChange={(event) => updateButton(index, { id: event.target.value })}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="w-36 space-y-1">
                    <Label className="text-xs">{tr("interactions-button-variant")}</Label>
                    <Select
                      value={button.variant}
                      onValueChange={(variant) => updateButton(index, { variant: variant as ButtonVariant })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BUTTON_VARIANTS.map((variant) => (
                          <SelectItem key={variant} value={variant}>{tr(VARIANT_LABEL_KEY[variant])}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={index === 0} onClick={() => moveButton(index, -1)} aria-label={tr("interactions-move-up")}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={index === dialog.buttons.length - 1} onClick={() => moveButton(index, 1)} aria-label={tr("interactions-move-down")}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={dialog.buttons.length <= 1} onClick={() => removeButton(index)} aria-label={tr("common-remove")}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Label className="text-xs">{tr("interactions-button-action")}</Label>
                    <Select
                      value={continuation.kind}
                      onValueChange={(kind) => updateButton(index, {
                        continuation: defaultContinuation(kind as ButtonContinuationKind, columns, otherDialogIds),
                      })}
                    >
                      <SelectTrigger className="w-56">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["proceed", "cancel", "set_fields", "open_dialog", "steel"] as const).map((kind) => (
                          <SelectItem key={kind} value={kind}>{tr(CONTINUATION_LABEL_KEY[kind])}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {continuation.kind === "cancel" && (
                      <Select
                        value={continuation.focus_column || NO_FOCUS}
                        onValueChange={(value) => updateButton(index, {
                          continuation: value === NO_FOCUS ? { kind: "cancel" } : { kind: "cancel", focus_column: value },
                        })}
                      >
                        <SelectTrigger className="w-52">
                          <SelectValue placeholder={tr("interactions-focus-column")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_FOCUS}>{tr("interactions-focus-none")}</SelectItem>
                          {columnNames.map((name) => (
                            <SelectItem key={name} value={name}>{name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}

                    {continuation.kind === "open_dialog" && (
                      otherDialogIds.length > 0 ? (
                        <Select
                          value={continuation.dialog_id}
                          onValueChange={(dialog_id) => updateButton(index, { continuation: { kind: "open_dialog", dialog_id } })}
                        >
                          <SelectTrigger className="w-52">
                            <SelectValue placeholder={tr("interactions-target-dialog")} />
                          </SelectTrigger>
                          <SelectContent>
                            {otherDialogIds.map((id) => (
                              <SelectItem key={id} value={id}>{id}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          value={continuation.dialog_id}
                          onChange={(event) => updateButton(index, { continuation: { kind: "open_dialog", dialog_id: event.target.value } })}
                          placeholder={tr("interactions-target-dialog")}
                          className="w-52 font-mono text-xs"
                        />
                      )
                    )}
                  </div>

                  {continuation.kind === "set_fields" && (
                    <div className="space-y-2 rounded-md border bg-background p-2.5">
                      {continuation.assignments.map((assignment, assignmentIndex) => {
                        const updateAssignment = (next: FieldAssignment) => {
                          updateButton(index, {
                            continuation: {
                              ...continuation,
                              assignments: continuation.assignments.map((item, idx) => (idx === assignmentIndex ? next : item)),
                            },
                          });
                        };
                        const setSourceKind = (kind: FieldValueSource["kind"]) => {
                          const value: FieldValueSource = kind === "clear" ? { kind: "clear" }
                            : kind === "column" ? { kind: "column", column: columnNames.find((name) => name !== assignment.column) ?? columnNames[0] ?? "" }
                              : { kind: "literal", value: "" };
                          updateAssignment({ ...assignment, value });
                        };
                        return (
                          <div key={assignmentIndex} className="flex flex-wrap items-center gap-2">
                            <Select
                              value={assignment.column}
                              onValueChange={(column) => updateAssignment({ ...assignment, column })}
                            >
                              <SelectTrigger className="w-40">
                                <SelectValue placeholder={tr("validation-column")} />
                              </SelectTrigger>
                              <SelectContent>
                                {columnNames.map((name) => (
                                  <SelectItem key={name} value={name}>{name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            <Select
                              value={assignment.value.kind}
                              onValueChange={(kind) => setSourceKind(kind as FieldValueSource["kind"])}
                            >
                              <SelectTrigger className="w-36">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="literal">{tr("interactions-source-literal")}</SelectItem>
                                <SelectItem value="column">{tr("interactions-source-column")}</SelectItem>
                                <SelectItem value="clear">{tr("interactions-source-clear")}</SelectItem>
                              </SelectContent>
                            </Select>

                            {assignment.value.kind === "literal" && (
                              <Input
                                value={assignment.value.value}
                                onChange={(event) => updateAssignment({ ...assignment, value: { kind: "literal", value: event.target.value } })}
                                placeholder={tr("interactions-value-placeholder")}
                                className="w-40"
                              />
                            )}
                            {assignment.value.kind === "column" && (
                              <Select
                                value={assignment.value.column}
                                onValueChange={(column) => updateAssignment({ ...assignment, value: { kind: "column", column } })}
                              >
                                <SelectTrigger className="w-40">
                                  <SelectValue placeholder={tr("validation-column")} />
                                </SelectTrigger>
                                <SelectContent>
                                  {columnNames.map((name) => (
                                    <SelectItem key={name} value={name}>{name}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}

                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="ml-auto h-8 w-8"
                              disabled={continuation.assignments.length <= 1}
                              onClick={() => updateButton(index, {
                                continuation: {
                                  ...continuation,
                                  assignments: continuation.assignments.filter((_, idx) => idx !== assignmentIndex),
                                },
                              })}
                              aria-label={tr("common-remove")}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        );
                      })}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => updateButton(index, {
                            continuation: {
                              ...continuation,
                              assignments: [
                                ...continuation.assignments,
                                { column: columnNames[0] ?? "", value: { kind: "literal", value: "" } },
                              ],
                            },
                          })}
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" />
                          {tr("interactions-add-assignment")}
                        </Button>
                        <div className="flex items-center gap-2">
                          <Label className="text-xs">{tr("interactions-after-set-fields")}</Label>
                          <Select
                            value={continuation.next}
                            onValueChange={(next) => updateButton(index, {
                              continuation: { ...continuation, next: next as AfterSetFields },
                            })}
                          >
                            <SelectTrigger className="w-44">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="stay_on_form">{tr("interactions-after-stay")}</SelectItem>
                              <SelectItem value="proceed">{tr("interactions-after-proceed")}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  )}

                  {continuation.kind === "steel" && (
                    <div className="space-y-1">
                      <SteelEditor
                        compact
                        label={null}
                        value={continuation.script}
                        onChange={(script) => updateButton(index, { continuation: { kind: "steel", script } })}
                        columns={steelColumns}
                        currentTable={tableName}
                        extraCompletions={interactionCompletions}
                      />
                      <p className="text-xs text-muted-foreground">{tr("interactions-steel-button-hint")}</p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
