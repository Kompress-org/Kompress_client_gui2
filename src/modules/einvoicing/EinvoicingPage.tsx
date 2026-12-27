import { useEffect, useMemo, useState } from "react";
import { Inbox, Lock, Mail, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/store";
import { canManage, STRUCT_VALIDATION } from "@/auth/authz";
import { useConnection } from "@/connection_management/store";
import { currentGeneration } from "@/connection_management/context";
import { translate as tr, translateError, useTranslation } from "@/i18n";
import { useModuleConfiguration, useWorkspaceResource, useWorkspaceSession } from "@/workspace/useModuleConfiguration";
import { workspaceSharedProfile } from "@/workspace/workspaceCache";
import { enabledModulesInTree, moduleScope } from "@/modules/shared/modules";
import { ModuleNotice, moduleUnavailable } from "@/modules/shared/ModuleNotice";
import { PageHeaderRow, PageLayout } from "@/shared/layout/PageLayout";
import { PageHeader } from "@/shared/layout/PageHeader";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { LoadingStatus } from "@/shared/layout/LoadingStatus";
import { RefreshButton } from "@/shared/layout/RefreshButton";
import { SectionSwitcher } from "@/shared/layout/SectionSwitcher";
import { Button } from "@/shared/ui/button";
import { TabsContent } from "@/shared/ui/tabs";
import { einvoicingApi, type Channel } from "./api";
import { setupApplied } from "./PresetList";
import { ToSendTab } from "./ToSendTab";
import { ReceivedInbox } from "./ReceivedInbox";
import { DigitalPostmanTab } from "./DigitalPostmanTab";

const Tab = { Send: "send", Received: "received", Postman: "postman" } as const;
type Tab = typeof Tab[keyof typeof Tab];
let lastTab: { scope: string; tab: Tab } | undefined;

async function loadSetup(profile: string, blocked: boolean) {
  const [presets, formats, mappings, channels, providers] = await Promise.all([
    einvoicingApi.einvoicingPresets(),
    blocked ? [] : einvoicingApi.einvoicingFormats(),
    blocked ? [] : einvoicingApi.xmlMappings(profile),
    blocked ? [] : einvoicingApi.einvoicingChannels(profile),
    blocked ? [] : einvoicingApi.einvoicingProviders(),
  ]);
  return { presets, formats, mappings, channels, providers };
}

export default function EinvoicingPage() {
  const auth = useAuth(); const connection = useConnection();
  const tree = useWorkspaceResource(useWorkspaceSession()?.profileTree);
  const profile = workspaceSharedProfile(tree);
  if (!tree || !profile) return <LoadingStatus label={tr("common-loading")} />;
  const scope = JSON.stringify([auth.serverId, auth.userId, auth.role, connection.endpoint, currentGeneration(), profile]);
  return <EinvoicingScope key={scope} scope={scope} profile={profile} enabled={enabledModulesInTree(tree, profile).includes("einvoicing")} />;
}

function EinvoicingScope({ scope, profile, enabled }: { scope: string; profile: string; enabled: boolean }) {
  useTranslation();
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = !enabled || moduleUnavailable(modules, "einvoicing");
  const permissions = useAuth(state => state.permissions);
  const [setup, setSetup] = useState<Awaited<ReturnType<typeof loadSetup>>>();
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(lastTab?.scope === scope ? lastTab.tab : Tab.Send);
  const [visited, setVisited] = useState<Tab[]>([]);

  useEffect(() => {
    if (modules.loading) return;
    let active = true;
    setError("");
    setSetup(undefined);
    void loadSetup(profile, blocked).then(next => {
      if (!active) return;
      if (!setupApplied(next.presets, next.channels)) setTab(Tab.Postman);
      setSetup(next);
    }).catch(cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [profile, blocked, modules.loading, modules.revision]);

  function updateChannel(name: string, saved?: Channel) {
    setSetup(previous => {
      if (!previous) return previous;
      const channels = previous.channels.filter(item => item.name !== name);
      if (saved) {
        const index = previous.channels.findIndex(item => item.name === name);
        channels.splice(index < 0 ? channels.length : index, 0, saved);
      }
      return { ...previous, channels };
    });
  }

  const unlocked = useMemo(() => !!setup && !blocked && setupApplied(setup.presets, setup.channels), [setup, blocked]);
  const active = unlocked ? tab : Tab.Postman;
  useEffect(() => {
    if (!setup) return;
    lastTab = { scope, tab: active };
    setVisited(previous => previous.includes(active) ? previous : [...previous, active]);
  }, [scope, active, setup]);

  // Keep a visited panel mounted so switching tabs never interrupts a save or loses a draft.
  const panel = (value: Tab) => ({
    value, forceMount: visited.includes(value) ? true as const : undefined,
    className: "min-w-0 data-[state=inactive]:hidden",
  });
  const icon = unlocked ? "max-sm:hidden" : "size-3";
  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("einvoicing-title")} hint="einvoicing-description" />
      {setup && active === Tab.Postman && canManage(permissions, STRUCT_VALIDATION) && <Button asChild size="sm" variant="outline">
        <Link to="/admin" state={{ tab: "invoice-validation" }}>{tr("validator-title")}</Link>
      </Button>}
    </PageHeaderRow>
    <ModuleNotice state={modules} module="einvoicing" unavailable={!enabled} />
    {error && <ErrorAlert>{error}
      <RefreshButton label={tr("common-refresh")} loading={modules.loading} onRefresh={modules.refresh} />
    </ErrorAlert>}
    {!setup && !error && !modules.loading && <LoadingStatus label={tr("common-loading")} />}
    {setup && !modules.loading && <SectionSwitcher<Tab> value={active} onSwitch={setTab} label={tr("einvoicing-title")}
      variant="line" className="gap-4" listClassName="w-full border-b sm:[&_button]:flex-none max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs" sections={[
        { value: Tab.Send, label: tr("postman-to-send"), disabled: !unlocked, icon: unlocked ? <Send className={icon} /> : <Lock className={icon} /> },
        { value: Tab.Received, label: tr("postman-received"), disabled: !unlocked, icon: unlocked ? <Inbox className={icon} /> : <Lock className={icon} /> },
        { value: Tab.Postman, label: tr("postman-title"), icon: <Mail className="max-sm:hidden" /> },
      ]}>
      <TabsContent {...panel(Tab.Send)}>
        {unlocked && <ToSendTab profile={profile} channels={setup.channels} mappings={setup.mappings} revision={modules.revision} />}
      </TabsContent>
      <TabsContent {...panel(Tab.Received)}>
        {unlocked && <ReceivedInbox profile={profile} channels={setup.channels} />}
      </TabsContent>
      <TabsContent {...panel(Tab.Postman)}>
        <DigitalPostmanTab {...setup} profile={profile} blocked={blocked} updateChannel={updateChannel} />
      </TabsContent>
    </SectionSwitcher>}
  </PageLayout>;
}
