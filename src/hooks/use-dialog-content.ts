import { useLayoutEffect, useRef } from "react";

export function useDialogContent<T>(open: boolean, content: T): T {
  const lastOpenContent = useRef(content);
  useLayoutEffect(() => {
    if (open) lastOpenContent.current = content;
  }, [open, content]);
  return open ? content : lastOpenContent.current;
}
