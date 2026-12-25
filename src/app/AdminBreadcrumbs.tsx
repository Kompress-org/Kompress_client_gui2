import { Fragment, useEffect, useState } from "react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/shared/ui/breadcrumb";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "@/i18n";
import { useWorkspace } from "@/workspace/store";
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
  "/history": "nav-history",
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
  const onRecordPage = location.pathname === "/record";
  const recordKey = useWorkspace((state) => {
    if (!onRecordPage) return "";
    const visible = state.recordBuffers.filter((buffer) => buffer.profile === "global" || buffer.profile === state.selectedProfile);
    const active = visible.find((buffer) => buffer.key === state.activeRecordBufferKey) ?? visible[0];
    if (!active) return "";
    return JSON.stringify([active.key, active.profile, active.table, active.id ?? "", active.version ?? "", active.label ?? ""]);
  });
  const selectedProfile = useWorkspace((state) => (onRecordPage ? "" : state.selectedProfile));
  const selectedProfileForTable = useWorkspace((state) => (onRecordPage ? "" : state.selectedProfileForTable));
  const selectedTable = useWorkspace((state) => (onRecordPage ? "" : state.selectedTable));
  const [lastToolPath, setLastToolPath] = useState(rememberedTool);
  const currentTool = ADMIN_TOOLS[location.pathname];

  useEffect(() => {
    if (!currentTool) return;
    setLastToolPath(location.pathname);
    try { sessionStorage.setItem(LAST_ADMIN_TOOL_KEY, location.pathname); } catch {}
  }, [currentTool, location.pathname]);

  async function go(path: string) {
    if (path !== `${location.pathname}${location.search}` && !await confirmDiscardUnsavedChanges()) return;
    navigate(path);
  }

  if (onRecordPage) {
    if (recordKey) {
      const [key, profile, table, id, version, label] = JSON.parse(recordKey) as [string, string, string, string, string, string];
      const recordPart = id
        ? version
          ? `#${id} · v${version}`
          : label
            ? `#${id} · ${label}`
            : `#${id}`
        : t("record-grid-new-row");
      const recordItems = [
        { label: profile, path: "/tables", active: false, className: "max-w-36 truncate", title: profile },
        { label: table, path: "/record", active: false, className: "max-w-44 truncate", title: table },
        { label: recordPart, path: `${key}:${recordPart}`, active: true, className: "max-w-64 truncate font-mono text-xs sm:text-sm", title: recordPart },
      ];
      return (
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap overflow-hidden">
            {recordItems.map((item, index) => (
              <Fragment key={item.path}>
                {index > 0 && <BreadcrumbSeparator className={index < recordItems.length - 1 ? "shrink-0 max-sm:hidden" : "shrink-0"} />}
                <BreadcrumbItem className={index < recordItems.length - 2 ? "min-w-0 max-sm:hidden" : "min-w-0"}>
                  {item.active ? (
                    <BreadcrumbPage className={item.className} title={item.title}>
                      {item.label}
                    </BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild>
                      <button type="button" className={item.className} title={item.title} onClick={() => void go(item.path)}>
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
  const profile = selectedProfileForTable || selectedProfile;
  const showProfileContext = !!profile && (!!tool?.tableScoped || location.pathname === "/admin");
  const showTableContext = showProfileContext && !!selectedTable;
  const adminParams = new URLSearchParams(location.search);
  const activeProfile = location.pathname === "/admin" && adminParams.has("profile") && !adminParams.has("table");
  const activeTable = location.pathname === "/admin" && adminParams.has("table");
  const activeAdmin = location.pathname === "/admin" && !activeProfile && !activeTable;

  const profilePath = `/admin?profile=${encodeURIComponent(profile)}`;
  const tablePath = `${profilePath}&table=${encodeURIComponent(selectedTable)}`;
  const items: { label: string; path: string; active: boolean; className?: string; title?: string }[] = [
    { label: t("nav-admin"), path: "/admin", active: activeAdmin },
    ...(tool ? [{ label: t(tool.labelKey), path: toolPath, active: !!currentTool }] : []),
    ...(showProfileContext ? [{ label: profile, path: profilePath, active: activeProfile, className: "max-w-48 truncate", title: profile }] : []),
    ...(showTableContext ? [{ label: selectedTable, path: tablePath, active: activeTable, className: "max-w-56 truncate", title: selectedTable }] : []),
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
