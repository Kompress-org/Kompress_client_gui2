import { create } from "zustand";
import { aiHelperApi, type AiHelperStreamEnvelope, type AiHelperToolTrace } from "@/ai_helper/api";
import { translateError } from "@/i18n";
import { sameChatHistory } from "./chatHistory";

export type AiHelperMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: AiHelperToolTrace[];
  error?: boolean;
};

type AiHelperState = {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  statusLoaded: boolean;
  enabled: boolean;
  /** Enabled, and holding an API key when the provider needs one. */
  configured: boolean;
  providerLabel: string;
  modelName: string;
  messages: AiHelperMessage[];
  streaming: boolean;
  activeRequestId: string | null;
  /** Names of guide tools running right now, in start order. */
  activeTools: string[];
  refreshStatus: () => Promise<void>;
  send: (text: string, language: string) => Promise<void>;
  handleStreamEvent: (envelope: AiHelperStreamEnvelope) => void;
  stop: () => Promise<void>;
  clearing: boolean;
  clear: (reviewed: AiHelperMessage[]) => Promise<void>;
};

/** The assistant reply of a request shares the request's id. */
function updateMessage(messages: AiHelperMessage[], id: string, change: (message: AiHelperMessage) => AiHelperMessage) {
  return messages.map((message) => message.id === id && message.role === "assistant" ? change(message) : message);
}

function failed(message: AiHelperMessage, text: string): AiHelperMessage {
  return { ...message, content: message.content ? `${message.content}\n\n${text}` : text, error: true };
}

export const useAiHelper = create<AiHelperState>((set, get) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggleOpen: () => set((state) => ({ open: !state.open })),
  statusLoaded: false,
  enabled: false,
  configured: false,
  providerLabel: "",
  modelName: "",
  messages: [],
  clearing: false,
  streaming: false,
  activeRequestId: null,
  activeTools: [],

  refreshStatus: async () => {
    try {
      const [view, presets] = await Promise.all([aiHelperApi.aiHelperGetConfig(), aiHelperApi.aiHelperPresets()]);
      const preset = presets.find((item) => item.kind === view.config.provider);
      const enabled = view.config.enabled;
      set({
        statusLoaded: true,
        enabled,
        configured: enabled && (view.has_api_key || preset?.requires_api_key === false),
        providerLabel: preset?.label ?? view.config.provider,
        modelName: view.config.model || preset?.default_model || "",
      });
    } catch {
      set({ statusLoaded: true, enabled: false, configured: false, providerLabel: "", modelName: "" });
    }
  },

  send: async (text, language) => {
    const message = text.trim();
    if (!message || get().streaming || get().clearing) return;
    const requestId = crypto.randomUUID();
    set((state) => ({
      messages: [
        ...state.messages,
        { id: crypto.randomUUID(), role: "user", content: message },
        { id: requestId, role: "assistant", content: "" },
      ],
      streaming: true,
      activeRequestId: requestId,
      activeTools: [],
    }));
    try {
      await aiHelperApi.aiHelperSendMessage(requestId, message, language);
    } catch (error) {
      if (get().activeRequestId !== requestId) return;
      set((state) => ({
        messages: updateMessage(state.messages, requestId, (reply) => failed(reply, translateError(error))),
        streaming: false,
        activeRequestId: null,
        activeTools: [],
      }));
    }
  },

  handleStreamEvent: ({ request_id, event }) => {
    // Events of a stopped or cleared request arrive late; they no longer belong to the chat.
    if (request_id !== get().activeRequestId) return;
    switch (event.kind) {
      case "text_delta":
        set((state) => ({ messages: updateMessage(state.messages, request_id, (reply) => ({ ...reply, content: reply.content + event.delta })) }));
        break;
      case "tool_started":
        set((state) => ({ activeTools: [...state.activeTools, event.name] }));
        break;
      case "tool_finished":
        set((state) => {
          const index = state.activeTools.indexOf(event.name);
          return { activeTools: index < 0 ? state.activeTools : state.activeTools.filter((_, at) => at !== index) };
        });
        break;
      case "done":
        set((state) => ({
          messages: updateMessage(state.messages, request_id, (reply) => ({ ...reply, content: event.reply || reply.content, tools: event.tools })),
          streaming: false,
          activeRequestId: null,
          activeTools: [],
        }));
        break;
      case "error":
        set((state) => ({
          messages: updateMessage(state.messages, request_id, (reply) => failed(reply, event.message)),
          streaming: false,
          activeRequestId: null,
          activeTools: [],
        }));
        break;
    }
  },

  stop: async () => {
    const requestId = get().activeRequestId;
    if (!requestId) return;
    // An unanswered placeholder would stay as an empty bubble.
    set((state) => ({
      messages: state.messages.filter((message) => message.id !== requestId || message.content !== ""),
      streaming: false,
      activeRequestId: null,
      activeTools: [],
    }));
    await aiHelperApi.aiHelperCancel(requestId);
  },

  clear: async (reviewed) => {
    if (get().clearing || !get().open || !sameChatHistory(reviewed, get().messages)) return;
    set({ clearing: true });
    try {
      await get().stop();
      await aiHelperApi.aiHelperClearHistory();
      set({ messages: [] });
    } finally {
      set({ clearing: false });
    }
  },
}));
