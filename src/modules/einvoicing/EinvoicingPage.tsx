import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Inbox, Lock, Mail, Send, Table2 } from "lucide-react";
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
import { accountEnvironment, currentChannel, invoiceSetup } from "./postman/setup";
import type { HistoryFilter } from "./ChannelPicker";
import { ToSendTab } from "./ToSendTab";
import { ReceivedInbox } from "./ReceivedInbox";
import { keptChannel, showChannel } from "./received/inbox";
import { DigitalPostmanTab, type PostmanSetup } from "./DigitalPostmanTab";
import { InvoiceTablesTab } from "./InvoiceTablesTab";
import { useInvoiceSetup } from "./useInvoiceSetup";

const Tab = { Send: "send", Received: "received", Postman: "postman", Tables: "tables" } as const;
type Tab = typeof Tab[keyof typeof Tab];
let lastTab: { scope: string; tab: Tab } | undefined;

export function initialTab(channels: Awaited<ReturnType<typeof einvoicingApi.einvoicingChannels>>, selected: Tab = Tab.Send): Tab {
  if (!channels.length) return Tab.Tables;
  const current = currentChannel(channels);
  // Invoices set up without an account can still be issued as PDF.
  return current?.protocol === Protocol.Ipostar && !current.account?.environment ? Tab.Postman : selected;
}

export async function loadSetup(profile: string, blocked: boolean) {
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

/** Who is signed in where, and the shared profile of the invoices. Undefined until the workspace is read. */
export function useInvoiceScope() {
  const auth = useAuth(); const connection = useConnection();
  const tree = useWorkspaceResource(useWorkspaceSession()?.profileTree);
  const profile = workspaceSharedProfile(tree);
  if (!tree || !profile) return;
  const scope = JSON.stringify([auth.serverId, auth.userId, auth.role, connection.endpoint, currentGeneration(), profile]);
  return { scope, profile, enabled: enabledModulesInTree(tree, profile).includes("einvoicing") };
}

/** The next opening of the page starts in Received. */
export function showReceived(scope: string) {
  lastTab = { scope, tab: Tab.Received };
}

export default function EinvoicingPage() {
  const page = useInvoiceScope();
  if (!page) return <LoadingStatus label={tr("common-loading")} />;
  return <EinvoicingScope key={page.scope} {...page} />;
}

type ModuleState = ReturnType<typeof useModuleConfiguration>;

function invoiceModuleEnabled(enabled: boolean, modules: ModuleState) {
  return enabled && !moduleUnavailable(modules, "einvoicing");
}

function EinvoicingScope({ scope, profile, enabled }: { scope: string; profile: string; enabled: boolean }) {
  useTranslation();
  const [params] = useSearchParams();
  const reviewing = params.get("review") === "1";
  const modules = useModuleConfiguration(moduleScope(profile));
  const blocked = !invoiceModuleEnabled(enabled, modules);
  const [filter, setFilter] = useState(() => keptChannel(scope));
  const [report, setReport] = useState<{ name: string; test: ChannelTest }>();
  const [setup, setSetup] = useState<Awaited<ReturnType<typeof loadSetup>>>();
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(lastTab?.scope === scope ? lastTab.tab : Tab.Send);

  useEffect(() => {
    if (modules.loading) return;
    let active = true;
    setError("");
    setSetup(undefined);
    void loadSetup(profile, blocked).then(next => {
      if (!active) return;
      setTab(selected => reviewing && next.channels.length ? Tab.Send : initialTab(next.channels, selected));
      setSetup(next);
    }).catch(cause => { if (active) setError(translateError(cause)); });
    return () => { active = false; };
  }, [profile, blocked, modules.loading, modules.revision, reviewing]);

  return <PageLayout>
    <PageHeaderRow>
      <PageHeader title={tr("einvoicing-title")} hint="postman-help" />
    </PageHeaderRow>
    <ModuleNotice state={modules} module="einvoicing" unavailable={!enabled} />
    {error && <ErrorAlert>{error}
      <RefreshButton loading={modules.loading} onRefresh={modules.refresh} />
    </ErrorAlert>}
    {!setup && !error && !modules.loading && <LoadingStatus label={tr("common-loading")} />}
    {setup && !modules.loading && <InvoiceTabs scope={scope} tab={tab} onSwitch={setTab} enabled={enabled}
      modules={modules} filter={filter} onFilter={setFilter} postman={{
        ...setup, profile, report, verified: (name, test) => {
          setReport({ name, test });
          if (test.environment === ProviderEnvironment.Unspecified) return;
          setSetup(previous => previous && ({ ...previous, channels: previous.channels.map(item =>
            item.name === name && item.account && !item.account.environment
              ? { ...item, account: { ...item.account, environment: test.environment } } : item) }));
        },
        showInvoices: name => {
          setFilter(name);
          showChannel(scope, profile, name);
          setTab(Tab.Received);
        },
        saved: async () => {
          setFilter("");
          setSetup(await loadSetup(profile, false));
        },
      }} />}
  </PageLayout>;
}

export function InvoiceTabs({ scope, tab, onSwitch, enabled, modules, filter, onFilter, postman }: HistoryFilter & {
  scope: string; tab: Tab; onSwitch: (tab: Tab) => void; enabled: boolean; modules: ModuleState;
  postman: PostmanSetup;
}) {
  const unlocked = invoiceModuleEnabled(enabled, modules);
  const active = unlocked || tab === Tab.Postman ? tab : Tab.Tables;
  const [visited, setVisited] = useState<Tab[]>([]);
  useEffect(() => {
    lastTab = { scope, tab: active };
    setVisited(previous => previous.includes(active) ? previous : [...previous, active]);
  }, [scope, active]);
  const { profile } = postman;
  const installation = useInvoiceSetup(profile);
  const accounts = postman.channels.filter(item => item.endpoint || item.account?.until);
  const history = { filter: accounts.some(item => item.name === filter) ? filter : "", onFilter };
  function openPostman() {
    onSwitch(Tab.Postman);
    // Send or Received may already know more about the account than the loaded setup. If it
    // cannot be loaded, the page still shows the last one and its own test finds out the same.
    void postman.saved().catch(() => {});
  }
  // Keep a visited panel mounted so switching tabs never interrupts a save or loses a draft.
  const panel = (value: Tab) => ({
    value, forceMount: visited.includes(value) ? true as const : undefined,
    className: "min-w-0 data-[state=inactive]:hidden",
  });
  const icon = unlocked ? "max-sm:hidden" : "size-3 max-sm:hidden";
  return <SectionSwitcher<Tab> value={active} onSwitch={onSwitch} label={tr("einvoicing-title")}
      variant="line" className="gap-4" listClassName="w-full border-b sm:[&_button]:flex-none
        max-sm:grid max-sm:grid-cols-[1fr_1fr_1.2fr_1.2fr] max-sm:items-stretch
        max-sm:[&_button]:whitespace-normal max-sm:[&_button]:px-0 max-sm:[&_button]:text-xs" sections={[
        { value: Tab.Send, label: tr("postman-to-send"), disabled: !unlocked, icon: unlocked ? <Send className={icon} /> : <Lock className={icon} /> },
        { value: Tab.Received, label: tr("postman-received"), disabled: !unlocked, icon: unlocked ? <Inbox className={icon} /> : <Lock className={icon} /> },
        { value: Tab.Postman, label: tr("postman-title"), icon: <Mail className="max-sm:hidden" /> },
        { value: Tab.Tables, label: tr("postman-tables"), icon: <Table2 className="max-sm:hidden" /> },
      ]}>
      <TabsContent {...panel(Tab.Send)}>
        {unlocked && <ToSendTab profile={profile} setup={invoiceSetup(postman.channels)} channels={accounts} {...history} openPostman={openPostman} mappings={postman.mappings} />}
      </TabsContent>
      <TabsContent {...panel(Tab.Received)}>
        {unlocked && <ReceivedInbox scope={scope} profile={profile} active={active === Tab.Received} channels={accounts} {...history} openPostman={openPostman} />}
      </TabsContent>
      <TabsContent {...panel(Tab.Postman)}>
        <DigitalPostmanTab {...postman} installation={installation} />
      </TabsContent>
      <TabsContent {...panel(Tab.Tables)}>
        <InvoiceTablesTab profile={profile} presets={postman.presets} channels={postman.channels} installation={installation} />
      </TabsContent>
    </SectionSwitcher>;
}
