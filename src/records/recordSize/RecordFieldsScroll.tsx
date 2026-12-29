import type { ReactNode } from "react";
import { FieldPopupClassName } from "@/shared/ui/field-popup";

export function RecordFieldsScroll({ children }: { children: ReactNode }) {
  return (
    <div className="record-fields-scroll record-scaled">
      <FieldPopupClassName.Provider value="record-text">{children}</FieldPopupClassName.Provider>
    </div>
  );
}
