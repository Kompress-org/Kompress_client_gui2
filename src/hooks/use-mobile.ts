import * as React from "react"

const MOBILE_BREAKPOINT = 768
const MOBILE_BREAKPOINT_REM = 48

function isCompactViewport() {
  const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return window.innerWidth < Math.max(MOBILE_BREAKPOINT, MOBILE_BREAKPOINT_REM * rootFontSize)
}

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== "undefined" ? isCompactViewport() : false
  )

  React.useEffect(() => {
    const onChange = () => setIsMobile(isCompactViewport())
    const observer = new MutationObserver(onChange)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] })
    window.addEventListener("resize", onChange)
    onChange()
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", onChange)
    }
  }, [])

  return isMobile
}
