import { isAdminRole, permitsTable } from "@/auth/authz";
import { useAuth } from "@/auth/store";
import { translate as tr, translateError } from "@/i18n";
import { exactRecordTarget } from "@/records/lib/openExactRecord";
import { requestConfirm } from "@/shared/utils/confirmService";
import { showErrorDialog } from "@/shared/utils/errorDialog";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { recordBuffersSettled, useWorkspace, type WorkspaceState } from "@/workspace/store";

type Leave = () => Promise<boolean>;
const label = (profile: string) => profile === "global" ? tr("admin-global-label") : profile;

/**
 * Selects the profile an action needs. The person confirms before leaving the one they work in. False when they decline,
 * and the action must then not go on. `leave` asks about unsaved work, only once the switch is approved.
 */
export async function switchProfile(profile: string, leave?: Leave): Promise<boolean> {
  const before = useWorkspace.getState();
  const from = before.selectedProfile;
  if (!profile) return false;
  if (from && from !== profile && !await requestConfirm({
    title: tr("profile-switch-title", { profile: label(profile) }),
    description: tr("profile-switch-help", { current: label(from), profile: label(profile) }),
    confirmLabel: tr("profile-switch-confirm"),
  })) return false;
  return select(profile, before, leave);
}

/** The person picked this profile in a list, so only unsaved work is asked about. True when it is selected afterwards. */
export async function chooseProfile(profile: string): Promise<boolean> {
  const before = useWorkspace.getState();
  if (!profile) return false;
  return profile === before.selectedProfile || select(profile, before, confirmDiscardUnsavedChanges);
}

async function select(profile: string, before: WorkspaceState, leave?: Leave): Promise<boolean> {
  if (leave && !await leave()) return false;
  const now = useWorkspace.getState();
  // The answer was given for this profile and this person only.
  if (now.selectedProfile !== before.selectedProfile || now.recordBufferServerId !== before.recordBufferServerId
    || now.recordBufferUsername !== before.recordBufferUsername) return false;
  if (now.selectedProfile !== profile) {
    try {
      await now.setSelectedProfile(profile);
    } catch (cause) {
      showErrorDialog(translateError(cause));
      return false;
    }
  }
  return useWorkspace.getState().selectedProfile === profile;
}

/** Shared records open in every profile, so they never need a switch. */
export async function switchRecordProfile(profile: string, leave?: Leave): Promise<boolean> {
  if (profile === "global") return leave ? leave() : true;
  return switchProfile(profile, leave);
}

/** Checked before the person is asked to switch, so an approved switch does not end in a record that cannot be opened. */
export function canOpenRecord(profile: string, table: string, id?: unknown): boolean {
  const { role, permissions } = useAuth.getState();
  return !!profile && !!table && (id === undefined || !!exactRecordTarget(profile, table, id))
    && (isAdminRole(role) || permitsTable(permissions, profile, table, "read"));
}

/**
 * Opens records of a profile. They are only visible while that profile is selected, so this is the one way to open what may
 * belong to another one. False when the person declines or nothing was opened, and the caller must then stay on its page.
 */
export async function openInProfile(profile: string, open: () => boolean, leave?: Leave): Promise<boolean> {
  if (!await switchRecordProfile(profile, leave) || !open()) return false;
  await recordBuffersSettled();
  return true;
}
