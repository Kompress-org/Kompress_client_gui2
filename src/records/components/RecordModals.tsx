import type { Dispatch, SetStateAction } from "react";
import { translate as tr } from "@/i18n";
import { CurrencySourceNotice } from "@/modules/exchange_rates/components/CurrencySourceNotice";
import { CompanyPickDialog } from "@/records/companyPicker/CompanyPickDialog";
import { RecordPickDialog } from "@/records/components/RecordPickDialog";
import { modeLabel } from "@/records/components/LedgerChanges";
import { companyFieldDirectory, isCompanyTable, type CompanySelection } from "@/records/lib/companies";
import { hasManualValue } from "@/records/lib/computedScripts";
import { conflictClassificationLabel } from "@/records/lib/hydrateRecord";
import type { NewerLinkedValues } from "@/records/lib/linkVersions";
import type { ConflictState } from "@/records/lib/recordEditorHelpers";
import type { FormStateShape } from "@/records/lib/state";
import { linkScope } from "@/records/linkScope/linkScope";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Badge } from "@/shared/ui/badge";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { uiText } from "@/shared/utils/uiText";

export function RecordValueComparison({ values }: { values: { column: string; saved: string; latest: string }[] }) {
  return <>
    {/* Phones list the saved and latest values under each other instead of side by side. */}
    <dl className="space-y-2 text-sm md:hidden">
      {values.map((value) => (
        <div key={value.column} className="min-w-0 space-y-1 border-t pt-2">
          <dt className="font-medium [overflow-wrap:anywhere]">{value.column}</dt>
          <dd className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
            <span className="text-muted-foreground">{tr("record-link-saved")}</span>
            <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value.saved || "—"}</span>
            <span className="text-muted-foreground">{tr("record-link-latest")}</span>
            <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{value.latest || "—"}</span>
          </dd>
        </div>
      ))}
    </dl>
    <Table className="max-md:hidden">
      <TableHeader>
        <TableRow>
          <TableHead>{tr("td-column-name")}</TableHead>
          <TableHead>{tr("record-link-saved")}</TableHead>
          <TableHead>{tr("record-link-latest")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {values.map((value) => (
          <TableRow key={value.column}>
            <TableHead scope="row">{value.column}</TableHead>
            <TableCell className="whitespace-pre-wrap">{value.saved || "—"}</TableCell>
            <TableCell className="whitespace-pre-wrap">{value.latest || "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </>;
}

export type RecordModalsProps = {
  isActive: boolean;
  isPhone: boolean;
  editing: boolean;
  dirty: boolean;
  busy: boolean;
  mutationGuard: string | null;
  canUpdate: boolean;
  form: FormStateShape;
  currencyNotice: { source: string; currency: string; selected: string } | null;
  onCloseCurrencyNotice: () => void;
  linkReview: NewerLinkedValues[];
  noticesOpen: boolean;
  onNoticesOpenChange: (open: boolean) => void;
  barError: string;
  pricingNotice: string;
  pricingLoading: boolean;
  onRefreshPricing: () => void;
  fxHelp: string | null;
  onCopiedFields?: () => void;
  onAcceptLinkedRevision: (linkColumn: string, id: string, revision: string) => void;
  linkPickerOpen: boolean;
  onLinkPickerOpenChange: (open: boolean) => void;
  linkPickerProfile: string;
  linkPickerField: string;
  linkPickerTarget: string;
  linkPickerQuery: string;
  onSelectLink: (id: string, displayValues: string[], company?: CompanySelection) => void;
  onOpenCompanyCreate: () => void;
  conflictState: ConflictState | null;
  onSetConflictState: Dispatch<SetStateAction<ConflictState | null>>;
  onDiscardConflict: () => void;
  onApplyConflictChoices: () => void;
};

export function RecordModals({
  isActive,
  isPhone,
  editing,
  dirty,
  busy,
  mutationGuard,
  canUpdate,
  form,
  currencyNotice,
  onCloseCurrencyNotice,
  linkReview,
  noticesOpen,
  onNoticesOpenChange,
  barError,
  pricingNotice,
  pricingLoading,
  onRefreshPricing,
  fxHelp,
  onCopiedFields,
  onAcceptLinkedRevision,
  linkPickerOpen,
  onLinkPickerOpenChange,
  linkPickerProfile,
  linkPickerField,
  linkPickerTarget,
  linkPickerQuery,
  onSelectLink,
  onOpenCompanyCreate,
  conflictState,
  onSetConflictState,
  onDiscardConflict,
  onApplyConflictChoices,
}: RecordModalsProps) {
  return (
    <>
      <CurrencySourceNotice notice={isActive ? currencyNotice : null} onClose={onCloseCurrencyNotice} />

      <Dialog open={isActive && noticesOpen} onOpenChange={onNoticesOpenChange}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tr(linkReview.length && !linkReview.some(link => link.notify) ? "record-review-links" : "record-notices-title")}</DialogTitle>
            <DialogDescription className="sr-only">{tr("record-notices-title")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {barError && <ErrorAlert descriptionClassName="whitespace-pre-wrap break-words text-xs">{barError}</ErrorAlert>}
            {pricingNotice && (
              <ErrorAlert>
                {pricingNotice}
                <RefreshButton loading={pricingLoading} onRefresh={onRefreshPricing} />
              </ErrorAlert>
            )}
            {fxHelp && <p className="text-sm text-muted-foreground">{tr(fxHelp)}</p>}
            {linkReview.map((link) => (
              <section
                key={link.linkColumn}
                className={link.notify ? "rounded-lg border border-warning-text bg-warning-surface text-warning-surface-foreground p-3 space-y-2"
                  : "rounded-lg border p-3 space-y-2"}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-medium">{link.notify ? tr("record-link-newer", { link: link.linkColumn }) : link.linkColumn}</h2>
                  {onCopiedFields && <Button type="button" size="sm" variant="outline"
                    disabled={busy || editing || dirty}
                    onClick={() => { onNoticesOpenChange(false); onCopiedFields(); }}>
                    {tr("copied-fields-title")}
                  </Button>}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || editing || dirty || !!mutationGuard || !canUpdate}
                    onClick={() => { onNoticesOpenChange(false); onAcceptLinkedRevision(link.linkColumn, link.id, link.revision); }}
                  >
                    {tr("record-link-accept")}
                  </Button>
                </div>
                <p className={uiText.hint}>{tr("record-link-snapshot-hint")}</p>
                <RecordValueComparison values={link.values} />
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {isCompanyTable(linkPickerTarget) ? <CompanyPickDialog
        open={isActive && editing && linkPickerOpen}
        onOpenChange={onLinkPickerOpenChange}
        profile={form.ownerProfile}
        fieldName={linkPickerField}
        directory={companyFieldDirectory(form, linkPickerField)}
        register={form.values[form.fields.findIndex((field) => field.companySource?.linkColumn === linkPickerField)]}
        initialQuery={linkPickerQuery}
        isPhone={isPhone}
        onSelect={(company) => onSelectLink(company.id, [], company)}
        onCreate={onOpenCompanyCreate}
      /> : <RecordPickDialog
        open={isActive && editing && linkPickerOpen}
        onOpenChange={onLinkPickerOpenChange}
        profile={linkPickerProfile}
        fieldName={linkPickerField}
        targetTable={linkPickerTarget}
        scope={linkScope(form, linkPickerField)}
        initialQuery={linkPickerQuery}
        isPhone={isPhone}
        onChoose={onSelectLink}
      />}

      <Dialog
        open={isActive && conflictState !== null}
        onOpenChange={(open) => {
          if (!open) onSetConflictState(null);
        }}
      >
        <DialogContent className="grid max-h-[calc(100dvh-2rem)] max-w-4xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
          <DialogHeader>
            <DialogTitle>{tr("gui-review-concurrent-changes")}</DialogTitle>
            <DialogDescription>
              {tr("gui-this-record-changed-on-the-server-after-you-opened-it-c")}
            </DialogDescription>
          </DialogHeader>
          {conflictState && (() => {
            const changedFields = conflictState.review.fields.filter((field) => field.classification !== "unchanged");
            const missingChoices = conflictState.review.divergentFields.some((field) => {
              const choice = conflictState.choices[field.dataKey];
              return choice !== "mine" && choice !== "server";
            });
            return (
              <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4">
                <div className="min-h-0 space-y-2 overflow-y-auto pr-1">
                  {changedFields.length === 0 ? (
                    <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                      {tr("gui-no-field-level-differences-were-found-the-latest-server")}
                    </div>
                  ) : changedFields.map((field) => (
                    <div key={field.dataKey} className="space-y-2 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-medium" title={field.displayName}>
                          {field.displayName}
                        </span>
                        <Badge variant={field.classification === "divergent" ? "default" : "outline"}>
                          {conflictClassificationLabel(field.classification)}
                        </Badge>
                      </div>
                      <div className="layout-fields grid gap-2">
                        <div className="min-w-0 rounded bg-muted p-2">
                          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {tr("gui-your-draft")}
                          </div>
                          <div className="mt-1 break-words whitespace-pre-wrap text-sm">
                            {field.mineValue || "—"}
                            {field.override && ` · ${modeLabel(hasManualValue(field.override.mine) ? "manual" : field.override.automatic)}`}
                          </div>
                        </div>
                        <div className="min-w-0 rounded bg-muted p-2">
                          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {tr("gui-current-server")}
                          </div>
                          <div className="mt-1 break-words whitespace-pre-wrap text-sm">
                            {field.serverValue || "—"}
                            {field.override && ` · ${modeLabel(hasManualValue(field.override.server) ? "manual" : field.override.automatic)}`}
                          </div>
                        </div>
                      </div>
                      {field.classification === "divergent" && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-xs text-muted-foreground">{tr("gui-keep-2")}</span>
                          <Button
                            size="xs"
                            className="[@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3"
                            reserveBorder
                            variant={conflictState.choices[field.dataKey] === "mine" ? "default" : "outline"}
                            onClick={() => onSetConflictState((previous) => previous ? { ...previous, choices: { ...previous.choices, [field.dataKey]: "mine" } } : previous)}
                          >
                            {tr("gui-mine")}
                          </Button>
                          <Button
                            size="xs"
                            className="[@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3"
                            reserveBorder
                            variant={conflictState.choices[field.dataKey] === "server" ? "default" : "outline"}
                            onClick={() => onSetConflictState((previous) => previous ? { ...previous, choices: { ...previous.choices, [field.dataKey]: "server" } } : previous)}
                          >
                            {tr("gui-server")}
                          </Button>
                        </div>
                      )}
                      {field.classification === "server-refreshed" && (
                        <p className={uiText.hint}>
                          {tr("gui-this-value-is-server-owned-and-will-be-refreshed-automa")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => onSetConflictState(null)}>
                    {tr("gui-keep-editing")}
                  </Button>
                  <Button variant="ghost" onClick={onDiscardConflict}>{tr("gui-use-server-version")}</Button>
                  <Button disabled={missingChoices || busy} onClick={onApplyConflictChoices}>
                    {tr("gui-apply-choices")}
                  </Button>
                </DialogFooter>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </>
  );
}
