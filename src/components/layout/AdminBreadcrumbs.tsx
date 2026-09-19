import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "@/i18n";
import { useWorkspace } from "@/stores/app";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved";

const LAST_ADMIN_TOOL_KEY = "admin:lastTool";

const ADMIN_TOOLS: Record<string, { labelKey: string; tableScoped: boolean }> = {
  "/permissions": { labelKey: "nav-permissions", tableScoped: false },
  "/profile-settings": { labelKey: "nav-profile-settings", tableScoped: false },
  "/table-settings/data-entry": { labelKey: "settings-data-entry", tableScoped: true },
  "/table-settings": { labelKey: "nav-design", tableScoped: true },
  "/create-table": { labelKey: "nav-create-table", tableScoped: false },
  "/logic": { labelKey: "nav-table-logic", tableScoped: true },
  "/validation": { labelKey: "nav-validations", tableScoped: true },
  "/exchange-rates": { labelKey: "nav-rates", tableScoped: false },
  "/errors": { labelKey: "nav-errors", tableScoped: false },
  "/server": { labelKey: "nav-server", tableScoped: false },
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
  const [lastToolPath, setLastToolPath] = useState(rememberedTool);
  const currentTool = ADMIN_TOOLS[location.pathname];

  useEffect(() => {
    if (!currentTool) return;
    setLastToolPath(location.pathname);
    try { sessionStorage.setItem(LAST_ADMIN_TOOL_KEY, location.pathname); } catch {}
  }, [currentTool, location.pathname]);

  if (location.pathname !== "/admin" && !currentTool) return null;

  const toolPath = currentTool ? location.pathname : lastToolPath;
  const tool = ADMIN_TOOLS[toolPath];
  const profile = ws.selectedProfileForTable || ws.selectedProfile;
  const showProfileContext = !!profile && (!!tool?.tableScoped || location.pathname === "/admin");
  const showTableContext = showProfileContext && !!ws.selectedTable;
  const adminParams = new URLSearchParams(location.search);
  const activeProfile = location.pathname === "/admin" && adminParams.has("profile") && !adminParams.has("table");
  const activeTable = location.pathname === "/admin" && adminParams.has("table");
  const activeAdmin = location.pathname === "/admin" && !activeProfile && !activeTable;

  async function go(path: string) {
    if (path !== `${location.pathname}${location.search}` && !await confirmDiscardUnsavedChanges()) return;
    navigate(path);
  }

  const linkClass = "rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
  const currentClass = "rounded bg-accent px-1.5 py-1 font-medium text-foreground";
  const profilePath = `/admin?profile=${encodeURIComponent(profile)}`;
  const tablePath = `${profilePath}&table=${encodeURIComponent(ws.selectedTable)}`;

  return (
    <nav aria-label="Breadcrumb" className="mb-2 min-w-0 text-xs">
      <ol className="flex min-w-0 flex-wrap items-center gap-1">
        <li>
          <button
            type="button"
            aria-current={activeAdmin ? "page" : undefined}
            className={activeAdmin ? currentClass : linkClass}
            onClick={() => go("/admin")}
          >
            {t("nav-admin")}
          </button>
        </li>
        {tool && (
          <li className="flex min-w-0 items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <button
              type="button"
              aria-current={currentTool ? "page" : undefined}
              className={currentTool ? currentClass : linkClass}
              onClick={() => go(toolPath)}
            >
              {t(tool.labelKey)}
            </button>
          </li>
        )}
        {showProfileContext && (
          <li className="flex min-w-0 items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <button
              type="button"
              aria-current={activeProfile ? "page" : undefined}
              className={`${activeProfile ? currentClass : linkClass} max-w-48 truncate`}
              title={profile}
              onClick={() => go(profilePath)}
            >
              {profile}
            </button>
          </li>
        )}
        {showTableContext && (
          <li className="flex min-w-0 items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <button
              type="button"
              aria-current={activeTable ? "page" : undefined}
              className={`${activeTable ? currentClass : linkClass} max-w-56 truncate`}
              title={ws.selectedTable}
              onClick={() => go(tablePath)}
            >
              {ws.selectedTable}
            </button>
          </li>
        )}
      </ol>
    </nav>
  );
}
