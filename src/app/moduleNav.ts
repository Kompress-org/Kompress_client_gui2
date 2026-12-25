import { Archive, ArrowLeftRight, BookOpenCheck, Send, TableProperties, Tags } from "lucide-react";
import { canManage, canOpenAccounting, canReadExchangeRates, STRUCT_PROFILE } from "@/auth/authz";
import {
  ACCOUNTING_MODULE,
  BANK_RECONCILIATION_MODULE,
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

type ModuleNavItem = NavItem & { module: string; section: "data" | "management" };

// Menu entries owned by modules. An entry here is shown only for a profile that
// has its module enabled; a new module's page gets its menu entry here.
const moduleNav: ModuleNavItem[] = [
  { module: "eshop", section: "data", to: "/eshop", labelKey: "eshop-title", icon: Tags },
  { module: "sales", section: "data", to: "/sales", labelKey: "sales-title", icon: Tags },
  { module: "einvoicing", section: "data", to: "/einvoicing", labelKey: "einvoicing-title", icon: Send },
  { module: "connect_tables", section: "data", to: "/connect-tables", labelKey: "connect-title", icon: ArrowLeftRight },
  { module: "legal_archive", section: "data", to: "/legal-archive", labelKey: "legal-archive-title", icon: Archive },
  { module: ACCOUNTING_MODULE, section: "data", to: "/accounting", labelKey: "nav-accounting", icon: BookOpenCheck, needPerm: canOpenAccounting },
  { module: BANK_RECONCILIATION_MODULE, section: "data", to: "/bank-reconciliation", labelKey: "bank-title", icon: ArrowLeftRight },
  { module: PRICING_MODULE, section: "data", to: "/pricing", labelKey: "nav-pricing", icon: Tags },
  { module: INVENTORY_VALUATION_MODULE, section: "data", to: "/inventory", labelKey: "inventory-title", icon: TableProperties },
  { module: POSTING_TEMPLATES_MODULE, section: "management", to: "/posting-templates", labelKey: "posting-templates-admin-title", icon: BookOpenCheck, needPerm: (p) => canManage(p, STRUCT_PROFILE) },
  { module: EXCHANGE_RATES_MODULE, section: "management", to: "/exchange-rates", labelKey: "nav-rates", icon: ArrowLeftRight, needPerm: canReadExchangeRates },
];

/** Every module's entry for a section, enabled or not. */
export function allModuleNavItems(section: ModuleNavItem["section"]): ModuleNavItem[] {
  return moduleNav.filter((item) => item.section === section);
}
