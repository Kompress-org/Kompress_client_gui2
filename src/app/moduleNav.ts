import { Archive, ArrowLeftRight, BookOpenCheck, Send, TableProperties, Tags } from "lucide-react";
import { canManage, canOpenAccounting, canReadExchangeRates, STRUCT_PROFILE } from "@/auth/authz";
import { workspaceSharedProfile, type ProfileTree } from "@/workspace/workspaceCache";
import {
  ACCOUNTING_MODULE,
  BANK_RECONCILIATION_MODULE,
  enabledModulesInTree,
  EXCHANGE_RATES_MODULE,
  INVENTORY_VALUATION_MODULE,
  POSTING_TEMPLATES_MODULE,
  PRICING_MODULE,
} from "@/modules/shared/modules";

export type NavItem = {
  to: string;
  labelKey: string;
  icon: any;
  needTable?: boolean;
  admin?: boolean;
  superadmin?: boolean;
  match?: string[];
  settingsTo?: (selection: { table: string; profile: string }) => string | null;
  needPerm?: (perms: { object: string; action: string }[]) => boolean;
};

type ModuleNavItem = NavItem & { module: string; section: "data" | "management"; sharedProfile?: boolean };

// Shared pages use the workspace's shared modules without changing the selected profile.
const moduleNav: ModuleNavItem[] = [
  { module: "eshop", section: "data", to: "/eshop", labelKey: "eshop-title", icon: Tags },
  { module: "sales", section: "data", to: "/sales", labelKey: "sales-title", icon: Tags },
  { module: "einvoicing", sharedProfile: true, section: "data", to: "/einvoicing", labelKey: "einvoicing-title", icon: Send },
  { module: "connect_tables", section: "data", to: "/connect-tables", labelKey: "connect-title", icon: ArrowLeftRight },
  { module: "legal_archive", section: "data", to: "/legal-archive", labelKey: "legal-archive-title", icon: Archive },
  { module: ACCOUNTING_MODULE, section: "data", to: "/accounting", labelKey: "nav-accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
  { module: BANK_RECONCILIATION_MODULE, section: "data", to: "/bank-reconciliation", labelKey: "bank-title", icon: ArrowLeftRight },
  { module: PRICING_MODULE, section: "data", to: "/pricing", labelKey: "nav-pricing", icon: Tags },
  { module: INVENTORY_VALUATION_MODULE, section: "data", to: "/inventory", labelKey: "inventory-title", icon: TableProperties },
  { module: POSTING_TEMPLATES_MODULE, section: "management", to: "/posting-templates", labelKey: "posting-templates-admin-title", icon: BookOpenCheck, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
  { module: EXCHANGE_RATES_MODULE, section: "management", to: "/exchange-rates", labelKey: "nav-rates", icon: ArrowLeftRight, needPerm: canReadExchangeRates },
];

const sharedPages = new Set(moduleNav.filter(item => item.sharedProfile).map(item => item.to));

export function modulePageProfile(path: string, tree: ProfileTree | undefined, selected: string) {
  return sharedPages.has(path) ? workspaceSharedProfile(tree) : selected;
}

export function moduleNavItems(section: ModuleNavItem["section"], tree: ProfileTree | undefined, selected: string, offered?: string[]) {
  return moduleNav.filter(item => item.section === section).flatMap(item => {
    const profile = modulePageProfile(item.to, tree, selected);
    const enabled = !!tree && !!profile && enabledModulesInTree(tree, profile).includes(item.module);
    return enabled || offered?.includes(item.module) ? [{ ...item, enabled }] : [];
  });
}
