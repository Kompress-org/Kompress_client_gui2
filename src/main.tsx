import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import { applyCachedTheme, applyTheme, paletteDefaults } from "./lib/theme";
import { Toaster } from "@/components/ui/sonner";
import { initializeLanguage } from "@/i18n";

applyTheme(paletteDefaults);

// instant theme from localStorage before any Tauri invoke (avoids FOUC + get_settings latency)
try {
  const cached = localStorage.getItem("app:theme");
  if (cached) applyCachedTheme(cached);
} catch {}

try { initializeLanguage(localStorage.getItem("app:language")); } catch { initializeLanguage("en"); }

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <HashRouter>
      <App />
      <Toaster />
    </HashRouter>
  </React.StrictMode>,
);
