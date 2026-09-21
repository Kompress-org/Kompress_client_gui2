import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import { applyCachedTheme } from "./lib/theme";
import { DEFAULT_SETTINGS } from "./lib/settings/config";
import { Toaster } from "@/components/ui/sonner";
import { initializeLanguage } from "@/i18n";
import { showStartupError } from "./lib/startupError";

applyCachedTheme(DEFAULT_SETTINGS.theme);

// instant theme from localStorage before any Tauri invoke (avoids FOUC + get_settings latency)
try {
  const cached = localStorage.getItem("app:theme");
  if (cached) applyCachedTheme(cached);
} catch {}

try { initializeLanguage(localStorage.getItem("app:language")); } catch { initializeLanguage("en"); }

ReactDOM.createRoot(document.getElementById("root")!, { onUncaughtError: showStartupError }).render(
  <React.StrictMode>
    <HashRouter>
      <App />
      <Toaster />
    </HashRouter>
  </React.StrictMode>,
);
