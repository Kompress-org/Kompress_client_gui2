import { useCallback, useState } from "react";

export function useRecordNotices() {
  const [error, setError] = useState("");
  const [noticesOpen, setNoticesOpen] = useState(false);

  // Open on each failed attempt, even if a retry returns the same message.
  const setSaveError = useCallback((message: string) => {
    setError(message);
    setNoticesOpen(!!message);
  }, []);

  return { error, setError, setSaveError, noticesOpen, setNoticesOpen };
}
