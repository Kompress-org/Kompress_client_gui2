import type { HTMLAttributes, RefCallback } from "react";
import { Input } from "@/shared/ui/input";
import { WrappingInput } from "@/shared/ui/wrapping-input";

type PickerInputProps = HTMLAttributes<HTMLInputElement | HTMLTextAreaElement> & {
  ref?: RefCallback<HTMLInputElement | HTMLTextAreaElement>;
  wrapText?: boolean;
  autoComplete?: string;
  placeholder?: string;
  value: string;
  onValueChange: (value: string, selectionStart: number | null) => void;
};

/** Record rows grow with their value. Pickers in other forms keep their usual input. */
export function PickerInput({ wrapText, onValueChange, ...props }: PickerInputProps) {
  return wrapText ? (
    <WrappingInput {...props} className="flex-1 text-sm" onValueChange={onValueChange} />
  ) : (
    <Input {...props} type="text" className="h-8 min-w-0 flex-1 text-sm [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:text-[max(1rem,16px)]"
      onChange={(event) => onValueChange(event.target.value, event.target.selectionStart)} />
  );
}
