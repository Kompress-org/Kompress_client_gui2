import { translateSystemMessage } from "@/i18n";
export function showStartupError(error: unknown): void {
  console.error("Frontend startup failed:", error);
  let panel = document.getElementById("startup-error");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "startup-error";
    panel.setAttribute("role", "alert");
    panel.style.cssText = "position:fixed;inset:0;z-index:2147483647;overflow:auto;padding:24px;background:var(--background,#000);color:var(--foreground,#fff);font:14px/1.5 monospace;";
    document.body.appendChild(panel);
  }
  const heading = document.createElement("h1");
  heading.textContent = translateSystemMessage("The app could not start");
  const instructions = document.createElement("p");
  instructions.textContent = translateSystemMessage("Copy the error below when reporting this startup failure.");
  const details = document.createElement("pre");
  details.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;";
  details.textContent = error instanceof Error ? error.stack || error.message : String(error);
  panel.replaceChildren(heading, instructions, details);
}
