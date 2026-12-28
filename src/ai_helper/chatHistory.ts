type ChatMessage = { id: string };

// Streaming can change a reply's text while the question is open.
export function sameChatHistory(reviewed: readonly ChatMessage[], current: readonly ChatMessage[]) {
  return reviewed.length > 0 && reviewed.length === current.length
    && reviewed.every((message, index) => message.id === current[index].id);
}
