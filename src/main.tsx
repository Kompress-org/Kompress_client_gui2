import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import App from "./app/App";
import "./index.css";
import { applyCachedTheme } from "@/shared/theme/theme";
import { DEFAULT_SETTINGS } from "./diagnostics/settings/config";
import { Toaster } from "@/shared/ui/sonner";
import { CursorZoomController } from "@/cursor_zoom";
import { initializeLanguage } from "@/i18n";
import { queryClient } from "@/shared/api/queryClient";
import { showStartupError } from "@/shared/utils/startupError";

applyCachedTheme(DEFAULT_SETTINGS.theme);

// instant theme from localStorage before any Tauri invoke (avoids FOUC + get_settings latency)
try {
  const cached = localStorage.getItem("app:theme");
  if (cached) applyCachedTheme(cached);
} catch {}

try { initializeLanguage(localStorage.getItem("app:language")); } catch { initializeLanguage("en"); }

ReactDOM.createRoot(document.getElementById("root")!, { onUncaughtError: showStartupError }).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <App />
        <Toaster />
        <CursorZoomController />
      </HashRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
