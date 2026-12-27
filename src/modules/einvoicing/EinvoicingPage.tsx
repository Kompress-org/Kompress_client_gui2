import { useEffect, useState } from "react";
import { Inbox, Lock, Mail, Send } from "lucide-react";
import { useAuth } from "@/auth/store";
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
import { TabsContent } from "@/shared/ui/tabs";
import { einvoicingApi, Protocol, type ChannelTest } from "./api";
import { knownProvider, ProviderEnvironment } from "./postman/model";
import { setupPreset } from "./presets";
import { accountEnvironment, currentChannel } from "./postman/setup";
import { ParticipantLookup } from "./postman/ParticipantLookup";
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
    einvoicingApi.einvoicingProviders(),
  ]);
  for (const channel of channels) {
    channel.capabilities = knownProvider(providers, channel)?.capabilities ?? [];
    if (channel.account) channel.account.environment = accountEnvironment(channel, providers);
  }
  return { presets: presets.map(setupPreset), formats, mappings, channels, providers };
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
  const [filter, setFilter] = useState("");
  const [report, setReport] = useState<{ name: string; test: ChannelTest }>();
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
      const current = currentChannel(next.channels);
      if (!current || (current.protocol === Protocol.Ipostar && !current.account?.environment)) setTab(Tab.Postman);
      setSetup(next);
    }).catch(cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [profile, blocked, modules.loading, modules.revision]);

  const unlocked = !blocked;
  const accounts = setup?.channels.filter(item => item.endpoint || item.account?.until) ?? [];
  const history = {
    filter: accounts.some(item => item.name === filter) ? filter : "",
    onFilter: setFilter,
  };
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
      <PageHeader title={tr("einvoicing-title")} hint="postman-help" />
    </PageHeaderRow>
    {unlocked && setup && <ParticipantLookup key={currentChannel(accounts)?.account?.id} channel={currentChannel(accounts)} />}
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
        {unlocked && <ToSendTab profile={profile} channels={accounts} {...history} openPostman={() => setTab(Tab.Postman)} mappings={setup.mappings} revision={modules.revision} />}
      </TabsContent>
      <TabsContent {...panel(Tab.Received)}>
        {unlocked && <ReceivedInbox profile={profile} active={active === Tab.Received} channels={accounts} {...history} />}
      </TabsContent>
      <TabsContent {...panel(Tab.Postman)}>
        <DigitalPostmanTab {...setup} profile={profile} report={report} verified={(name, test) => {
          setReport({ name, test });
          if (test.environment === ProviderEnvironment.Unspecified) return;
          setSetup(previous => previous && ({ ...previous, channels: previous.channels.map(item =>
            item.name === name && item.account && !item.account.environment
              ? { ...item, account: { ...item.account, environment: test.environment } } : item) }));
        }} showInvoices={name => {
          setFilter(name);
          setTab(Tab.Received);
        }} saved={async () => {
          setFilter("");
          setSetup(await loadSetup(profile, false));
        }} />
      </TabsContent>
    </SectionSwitcher>}
  </PageLayout>;
}
