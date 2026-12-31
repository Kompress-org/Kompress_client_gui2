import { Fragment, useEffect, useState } from "react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/shared/ui/breadcrumb";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useTranslation } from "@/i18n";
import { breadcrumbTarget } from "@/workspace/profile_switch/adminShown";
import { canOpenRecord, openInProfile } from "@/workspace/profile_switch/profileSwitch";
import { useWorkspace } from "@/workspace/store";
import { recordSteps, type Step } from "@/workspace/way/way";
import { useCurrentPage } from "@/workspace/way/usePageWay";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";

const LAST_ADMIN_TOOL_KEY = "admin:lastTool";

const ADMIN_TOOLS: Record<string, { labelKey: string; tableScoped: boolean }> = {
  "/permissions": { labelKey: "nav-permissions", tableScoped: false },
  "/profile-settings": { labelKey: "nav-profile-settings", tableScoped: false },
  "/table-settings/data-entry": { labelKey: "settings-data-entry", tableScoped: true },
  "/table-settings": { labelKey: "nav-design", tableScoped: true },
  "/create-table": { labelKey: "nav-create-table", tableScoped: false },
  "/logic": { labelKey: "nav-table-logic", tableScoped: true },
  "/interactions": { labelKey: "nav-interactions", tableScoped: true },
  "/validation": { labelKey: "nav-validations", tableScoped: true },
  "/exchange-rates": { labelKey: "nav-rates", tableScoped: false },
  "/errors": { labelKey: "nav-errors", tableScoped: false },
  "/server": { labelKey: "nav-server", tableScoped: false },
};

const PAGE_LABELS: Record<string, string> = {
  "/home": "nav-home",
  "/tables": "nav-tables",
  "/record": "nav-record",
  "/settings": "nav-settings",
  "/diagnostics/keybindings": "nav-keybindings",
  "/import": "nav-import",
  "/export": "nav-export",
  "/qr-scan": "nav-qr-scan",
  "/documents": "nav-documents",
  "/analytics": "nav-analytics",
  "/accounting": "nav-accounting",
  "/posting-templates": "posting-templates-admin-title",
};

function rememberedTool() {
  try {
    const path = sessionStorage.getItem(LAST_ADMIN_TOOL_KEY) ?? "";
    return ADMIN_TOOLS[path] ? path : "";
  } catch {
    return "";
  }
}

export function AdminBreadcrumbs() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const ws = useWorkspace();
  const page = useCurrentPage(state => state.page);
  const [lastToolPath, setLastToolPath] = useState(rememberedTool);
  const currentTool = ADMIN_TOOLS[location.pathname];

  useEffect(() => {
    if (!currentTool) return;
    setLastToolPath(location.pathname);
    try { sessionStorage.setItem(LAST_ADMIN_TOOL_KEY, location.pathname); } catch {}
  }, [currentTool, location.pathname]);

  async function go(path: Step["to"]) {
    if (typeof path === "string") {
      if (path !== `${location.pathname}${location.search}` && !await confirmDiscardUnsavedChanges()) return;
      return navigate(path);
    }
    const { profile, table, id } = path;
    if (!canOpenRecord(profile, table, id)) return void toast.error(t("msg-cannot-open-the-selected-record"));
    const open = () => id ? ws.openExactRecord(profile, table, id) : ws.openRecordBuffer(profile, table);
    if (await openInProfile(profile, open, confirmDiscardUnsavedChanges)) navigate("/record");
  }

  const record = location.pathname === "/record" && recordSteps(ws, t("record-grid-new-row"));
  const trail = record || (page?.key === location.key && page);
  if (trail) {
    const { steps, phoneBack } = trail;
    return (
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap overflow-hidden">
          {steps.map((step, index) => {
            const active = index === steps.length - 1;
            const title = step.title ?? step.label;
            return (
              <Fragment key={index}>
                {index > 0 && <BreadcrumbSeparator className={active ? "shrink-0" : "shrink-0 max-sm:hidden"} />}
                <BreadcrumbItem className={active || index === phoneBack ? "min-w-0" : "min-w-0 max-sm:hidden"}>
                  {active ? (
                    <BreadcrumbPage className={record ? "max-w-64 truncate font-mono text-xs sm:text-sm" : "max-w-64 truncate"} title={title}>
                      {step.label}
                    </BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild>
                      <button type="button" className={index ? "max-w-44 truncate" : "max-w-36 truncate"} title={title} onClick={() => void go(step.to)}>
                        {step.label}
                      </button>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>
    );
  }

  if (location.pathname !== "/admin" && !currentTool) {
    const labelKey = PAGE_LABELS[location.pathname];
    if (!labelKey) return null;
    return (
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate">{t(labelKey)}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    );
  }

  const toolPath = currentTool ? location.pathname : lastToolPath;
  const tool = ADMIN_TOOLS[toolPath];
  const { profile, table, browsing } = breadcrumbTarget(location, ws);
  const showProfileContext = !!profile && (!!tool?.tableScoped || location.pathname === "/admin");
  const showTableContext = showProfileContext && !!table;
  const adminParams = new URLSearchParams(location.search);
  const activeProfile = location.pathname === "/admin" && adminParams.has("profile") && !adminParams.has("table");
  const activeTable = location.pathname === "/admin" && adminParams.has("table");
  const activeAdmin = location.pathname === "/admin" && !activeProfile && !activeTable;

  const profilePath = `/admin?profile=${encodeURIComponent(profile)}`;
  const tablePath = `${profilePath}&table=${encodeURIComponent(table)}`;
  const items: { label: string; path: string; active: boolean; className?: string; title?: string }[] = [
    { label: t("nav-admin"), path: "/admin", active: activeAdmin },
    // A table tool would open on the selected table, not on the one Admin only shows.
    ...(tool && !(browsing && tool.tableScoped) ? [{ label: t(tool.labelKey), path: toolPath, active: !!currentTool }] : []),
    ...(showProfileContext ? [{ label: profile, path: profilePath, active: activeProfile, className: "max-w-48 truncate", title: profile }] : []),
    ...(showTableContext ? [{ label: table, path: tablePath, active: activeTable, className: "max-w-56 truncate", title: table }] : []),
  ];

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap overflow-hidden">
        {items.map((item, index) => (
          <Fragment key={item.path}>
            {/* Phones keep only the last two levels; the earlier ones stay reachable from the sidebar. */}
            {index > 0 && <BreadcrumbSeparator className={index < items.length - 1 ? "shrink-0 max-sm:hidden" : "shrink-0"} />}
            <BreadcrumbItem className={index < items.length - 2 ? "min-w-0 max-sm:hidden" : "min-w-0"}>
              {item.active ? (
                <BreadcrumbPage className={item.className ?? "truncate"} title={item.title}>
                  {item.label}
                </BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <button type="button" className={item.className ?? "truncate"} title={item.title} onClick={() => void go(item.path)}>
                    {item.label}
                  </button>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
