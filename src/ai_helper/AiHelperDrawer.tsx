import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import { toast } from "sonner";
import { ChevronDown, CircleCheck, Eraser, LoaderCircle, Send, Settings, Sparkles, Square, TriangleAlert } from "lucide-react";
import type { AiHelperStreamEnvelope, AiHelperToolTrace } from "@/ai_helper/api";
import { translateError, useTranslation } from "@/i18n";
import { useKeymapModes } from "@/shared/keybindings/keybindings";
import { confirmDiscardUnsavedChanges } from "@/shared/utils/unsaved";
import { useDraftAction } from "@/shared/utils/useDraftAction";
import { cn } from "@/shared/utils/utils";
import { uiText } from "@/shared/utils/uiText";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";
import { ScrollArea } from "@/shared/ui/scroll-area";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { useAiHelper, type AiHelperMessage } from "./store";

const starterPrompts = [
  { labelKey: "ai-helper-starter-page" },
  { labelKey: "ai-helper-starter-shortcuts" },
  { labelKey: "ai-helper-starter-blocked" },
  { labelKey: "ai-helper-starter-period" },
];

const onboardingPoints = [
  { labelKey: "ai-helper-onboarding-screens" },
  { labelKey: "ai-helper-onboarding-shortcuts" },
  { labelKey: "ai-helper-onboarding-tasks" },
  { labelKey: "ai-helper-onboarding-blocked" },
];

/** Opens the helper from the top bar; the dot shows that it is switched on. */
export function AiHelperTrigger() {
  const { t } = useTranslation();
  const configured = useAiHelper((state) => state.configured);
  const toggleOpen = useAiHelper((state) => state.toggleOpen);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative shrink-0" aria-label={t("ai-helper-open")} onClick={toggleOpen}>
          <Sparkles />
          {configured && <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t("ai-helper-open")}</TooltipContent>
    </Tooltip>
  );
}

export function AiHelperDrawer() {
  const { language, t } = useTranslation();
  const nav = useNavigate();
  const open = useAiHelper((state) => state.open);
  const setOpen = useAiHelper((state) => state.setOpen);
  const configured = useAiHelper((state) => state.configured);
  const statusLoaded = useAiHelper((state) => state.statusLoaded);
  const providerLabel = useAiHelper((state) => state.providerLabel);
  const modelName = useAiHelper((state) => state.modelName);
  const messages = useAiHelper((state) => state.messages);
  const clearing = useAiHelper((state) => state.clearing);
  const clearHistory = useDraftAction([open, configured, messages.length, messages.at(-1)?.id]);
  const streaming = useAiHelper((state) => state.streaming);
  const activeTools = useAiHelper((state) => state.activeTools);
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);

  useKeymapModes(["ins"], open, { text: true });

  useEffect(() => {
    void useAiHelper.getState().refreshStatus();
    let disposed = false;
    // Outside Tauri (tests, browser preview) there is no event bridge; the helper then stays idle.
    const listeners: Promise<Array<() => void>> = Promise.all([
      listen<AiHelperStreamEnvelope>("ai-helper:stream", ({ payload }) => {
        if (!disposed) useAiHelper.getState().handleStreamEvent(payload);
      }),
      listen("ai-helper:config-changed", () => {
        if (!disposed) void useAiHelper.getState().refreshStatus();
      }),
    ]).catch(() => []);
    return () => {
      disposed = true;
      void listeners.then((unlisten) => unlisten.forEach((stop) => stop()));
    };
  }, []);

  useEffect(() => {
    followLatest.current = true;
    if (open) void useAiHelper.getState().refreshStatus();
  }, [open]);

  useEffect(() => {
    if (open && followLatest.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [open, messages, activeTools]);

  const send = (text: string) => {
    if (!text.trim() || streaming || useAiHelper.getState().clearing) return;
    followLatest.current = true;
    setInput("");
    void useAiHelper.getState().send(text, language);
  };

  const openSettings = async () => {
    setOpen(false);
    if (!await confirmDiscardUnsavedChanges()) return;
    nav("/settings?tab=ai");
  };

  const clear = () => {
    if (!messages.length || clearing) return;
    void clearHistory({
      title: t("ai-helper-clear"),
      description: t(streaming ? "chat-clear-streaming" : "chat-clear-history", { count: messages.length }),
      confirmLabel: t("ai-helper-clear"),
      destructive: true,
    }, () => useAiHelper.getState().clear(messages)).catch(error => toast.error(translateError(error)));
  };

  const stop = () => {
    useAiHelper.getState().stop().catch((error) => toast.error(translateError(error)));
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {input.trim() && <span hidden data-unsent-chat="" />}
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] sm:max-w-md flex flex-col max-sm:border-l-0"
        onOpenAutoFocus={(event) => {
          // On touch phones focusing the field would raise the keyboard over the conversation.
          if (!inputRef.current || window.matchMedia?.("(pointer: coarse)").matches) return;
          event.preventDefault();
          inputRef.current.focus();
        }}
      >
        <SheetHeader className="border-b pr-12">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="size-4 shrink-0 text-primary-text" aria-hidden />
            <SheetTitle className="min-w-0 flex-1 truncate">{t("ai-helper-title")}</SheetTitle>
            {configured && (
              <Button variant="ghost" size="icon-sm" className="max-sm:size-9" aria-label={t("ai-helper-clear")} title={t("ai-helper-clear")} disabled={clearing || messages.length === 0} onClick={clear}>
                <Eraser />
              </Button>
            )}
            <Button variant="ghost" size="icon-sm" className="max-sm:size-9" aria-label={t("ai-helper-settings")} title={t("ai-helper-settings")} onClick={() => void openSettings()}>
              <Settings />
            </Button>
          </div>
          <SheetDescription className="truncate">
            {configured ? [providerLabel, modelName].filter(Boolean).join(" · ") : t("ai-helper-read-only")}
          </SheetDescription>
        </SheetHeader>

        {!statusLoaded ? (
          <div className="p-4"><LoadingLine label={t("app-loading")} /></div>
        ) : !configured ? (
          <Onboarding onConfigure={() => void openSettings()} />
        ) : (
          <>
            <ScrollArea className="min-h-0 flex-1" onScrollCapture={({ target }) => {
              if (target instanceof HTMLElement && target.dataset.slot === "scroll-area-viewport") {
                followLatest.current = target.scrollHeight - target.clientHeight - target.scrollTop <= 24;
              }
            }}>
              <div className="space-y-4 p-4 max-sm:px-3">
                {messages.length === 0 ? (
                  <div className="space-y-3">
                    <p className="text-sm">{t("ai-helper-greeting")}</p>
                    <div className="flex flex-col gap-2">
                      {starterPrompts.map((prompt) => (
                        <Button key={prompt.labelKey} variant="outline" size="sm" className="h-auto justify-start whitespace-normal py-2 text-left font-normal max-sm:min-h-11" onClick={() => send(t(prompt.labelKey))}>
                          {t(prompt.labelKey)}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : messages.map((message) => <MessageBubble key={message.id} message={message} />)}
                {streaming && (
                  <LoadingLine label={activeTools.length > 0 ? t("ai-helper-tools-running", { tools: activeTools.join(", ") }) : t("ai-helper-thinking")} />
                )}
                <div ref={endRef} />
              </div>
            </ScrollArea>

            <form
              className="space-y-2 border-t p-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              onSubmit={(event) => {
                event.preventDefault();
                send(input);
              }}
            >
              <div className="flex items-end gap-2">
                <Textarea
                  ref={inputRef}
                  rows={2}
                  enterKeyHint="send"
                  className="max-h-40 min-h-10 flex-1 resize-none max-sm:max-h-[30dvh] max-sm:min-h-11"
                  value={input}
                  placeholder={t("ai-helper-input-placeholder")}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    send(input);
                  }}
                />
                {streaming ? (
                  <Button type="button" variant="outline" size="icon" className="max-sm:size-11" aria-label={t("ai-helper-stop")} title={t("ai-helper-stop")} onClick={stop}>
                    <Square />
                  </Button>
                ) : (
                  <Button type="submit" size="icon" className="max-sm:size-11" aria-label={t("ai-helper-send")} title={t("ai-helper-send")} disabled={clearing || !input.trim()}>
                    <Send />
                  </Button>
                )}
              </div>
              <p className={cn(uiText.hint, "text-center")}>{t("ai-helper-footer")}</p>
            </form>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function LoadingLine({ label }: { label: string }) {
  return (
    <p role="status" className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground motion-safe:animate-pulse">
      <LoaderCircle aria-hidden className="size-3.5 shrink-0 motion-safe:animate-spin" />
      <span className="min-w-0 truncate">{label}</span>
    </p>
  );
}

function Onboarding({ onConfigure }: { onConfigure: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4 p-4">
      <div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm font-medium">{t("ai-helper-onboarding-title")}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {onboardingPoints.map((point) => <li key={point.labelKey}>{t(point.labelKey)}</li>)}
        </ul>
        <p className={uiText.hint}>{t("ai-helper-onboarding-privacy")}</p>
      </div>
      <Button className="w-full" onClick={onConfigure}>
        <Settings />
        {t("ai-helper-configure")}
      </Button>
    </div>
  );
}

function MessageBubble({ message }: { message: AiHelperMessage }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground [overflow-wrap:anywhere]">
          {message.content}
        </div>
      </div>
    );
  }
  // The placeholder of a running request shows nothing until its first words arrive.
  if (!message.content && !message.tools?.length) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      {message.content && (
        <div className={cn(
          "max-w-[95%] space-y-2 rounded-lg border px-3 py-2 text-sm [overflow-wrap:anywhere]",
          message.error ? "border-destructive-text text-destructive-text" : "bg-muted/40",
        )}>
          <FormattedText text={message.content} />
        </div>
      )}
      {message.tools && message.tools.length > 0 && <ToolTraces tools={message.tools} />}
    </div>
  );
}

function ToolTraces({ tools }: { tools: AiHelperToolTrace[] }) {
  const { t } = useTranslation();
  return (
    <Collapsible className="group">
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="xs" className="font-normal text-muted-foreground">
          {t("ai-helper-tools-used", { count: tools.length })}
          <ChevronDown className="transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="space-y-1 pl-2 text-xs text-muted-foreground">
          {tools.map((tool, index) => (
            <li key={index} className="flex items-center gap-1.5">
              {tool.ok
                ? <CircleCheck aria-hidden className="size-3.5 shrink-0" />
                : <TriangleAlert aria-hidden className="size-3.5 shrink-0 text-warning-text" />}
              <code className="font-mono [overflow-wrap:anywhere]">{tool.name}</code>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

type Block =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "heading"; text: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "numbers"; start: number; items: string[] }
  | { kind: "code"; text: string };

/** Splits a reply into paragraphs, lists and code; items of one list may be separated by blank lines. */
function blocks(text: string): Block[] {
  const result: Block[] = [];
  const lines = text.split(/\r?\n/);
  let afterBlank = true;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const last = result.at(-1);
    if (line.trimStart().startsWith("```")) {
      const code: string[] = [];
      while (++index < lines.length && !lines[index].trimStart().startsWith("```")) code.push(lines[index]);
      result.push({ kind: "code", text: code.join("\n") });
      afterBlank = true;
      continue;
    }
    if (!line.trim()) {
      afterBlank = true;
      continue;
    }
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const number = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (heading) result.push({ kind: "heading", text: heading[1] });
    else if (bullet) {
      if (last?.kind === "bullets") last.items.push(bullet[1]);
      else result.push({ kind: "bullets", items: [bullet[1]] });
    } else if (number) {
      if (last?.kind === "numbers") last.items.push(number[2]);
      else result.push({ kind: "numbers", start: Number(number[1]), items: [number[2]] });
    } else if (!afterBlank && last?.kind === "paragraph") last.lines.push(line);
    else if (!afterBlank && (last?.kind === "bullets" || last?.kind === "numbers")) last.items[last.items.length - 1] += ` ${line.trim()}`;
    else result.push({ kind: "paragraph", lines: [line] });
    afterBlank = false;
  }
  return result;
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, index): ReactNode => {
        if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
        if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
          return <code key={index} className="rounded border bg-muted px-1 py-0.5 font-mono text-[0.85em]">{part.slice(1, -1)}</code>;
        }
        return part;
      })}
    </>
  );
}

function FormattedText({ text }: { text: string }) {
  return (
    <>
      {blocks(text).map((block, index) => {
        switch (block.kind) {
          case "heading":
            return <p key={index} className="font-semibold"><Inline text={block.text} /></p>;
          case "bullets":
            return <ul key={index} className="list-disc space-y-1 pl-5">{block.items.map((item, at) => <li key={at}><Inline text={item} /></li>)}</ul>;
          case "numbers":
            return <ol key={index} start={block.start} className="list-decimal space-y-1 pl-5">{block.items.map((item, at) => <li key={at}><Inline text={item} /></li>)}</ol>;
          case "code":
            return <pre key={index} className="overflow-x-auto rounded border bg-muted p-2 font-mono text-xs">{block.text}</pre>;
          case "paragraph":
            return <p key={index} className="whitespace-pre-wrap"><Inline text={block.lines.join("\n")} /></p>;
        }
      })}
    </>
  );
}
