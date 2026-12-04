import "./utils/consoleGuard.js";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import AppProviders from "./app/AppProviders.jsx";
import { BrowserRouter, HashRouter } from "react-router-dom";
import { installMockApi } from "./mocks/mockServer.js";
import { getUiMode } from "./utils/uiMode.js";
import { applyFontScale, getFontScale } from "./utils/fontScale.js";

function installExtensionApiBridge() {
  if (typeof window === "undefined") return;
  if (window.__APP_UI_MODE__ !== "extension") return;

  const apiBaseUrl =
    window.__API_BASE_URL__ ||
    import.meta.env.VITE_API_BASE_URL ||
    "http://192.168.85.50:3000";
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input, init) => {
    if (typeof input === "string" && input.startsWith("/api")) {
      return originalFetch(`${apiBaseUrl}${input}`, init);
    }

    if (input instanceof Request && input.url.startsWith("/api")) {
      const absoluteUrl = `${apiBaseUrl}${input.url}`;
      const rewrittenRequest = new Request(absoluteUrl, input);
      return originalFetch(rewrittenRequest, init);
    }

    return originalFetch(input, init);
  };
}

installExtensionApiBridge();
installMockApi();

window.addEventListener("unhandledrejection", (event) => {
  if (
    event.reason?.message?.includes("message channel closed") ||
    event.reason?.message?.includes("listener indicated an asynchronous response")
  ) {
    event.preventDefault();
  }
});

// Tamaño de letra elegido por el usuario (antes de pintar, sin parpadeo).
applyFontScale(getFontScale());

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AppProviders>
        {getUiMode() === "extension" ? (
          <HashRouter>
            <App uiMode="extension" />
          </HashRouter>
        ) : (
          <BrowserRouter>
            <App uiMode="default" />
          </BrowserRouter>
        )}
    </AppProviders>
  </StrictMode>,
);
