import { createContext } from "react"

// Field popups keep their React context when Radix moves them outside the form's DOM.
export const FieldPopupClassName = createContext<string | undefined>(undefined)
