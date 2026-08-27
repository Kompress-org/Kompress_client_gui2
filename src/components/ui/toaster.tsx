import { cn } from "@/lib/utils";

export function Toaster() {
  return null;
}
export function useToast() {
  return { toast: (opts: any) => console.log(opts), toasts: [] as any[] };
}
