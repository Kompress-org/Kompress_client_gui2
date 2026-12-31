import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Columns2, Rows2, X } from "lucide-react";
import { translate as tr } from "@/i18n";
import { RECORD_PHONE_MEDIA, useRecordLayout } from "@/records/lib/recordLayoutStore";
import { recordTabStatus } from "@/records/lib/recordTabStatus";
import { keybindingLabel } from "@/shared/keybindings/keybindingLabels";
import { guideSurface, keysFor, registerActions, subscribeGuideSurface } from "@/shared/keybindings/keybindings";
import { Button } from "@/shared/ui/button";
import { useWorkspace, type RecordBuffer } from "@/workspace/store";
import { acceptsPaneKeys, focusRecordPane, paneBindings, paneLimits, panePercent, pressPaneButton, resizeKey, type PaneLimits } from "./paneLayout";
import type { RecordPaneDirection } from "./workspace";

export function useRecordPanes(activeKey: string | undefined, split: RecordPaneDirection | undefined) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [limits, setLimits] = useState(() => paneLimits(0, 0));
  const keysAllowed = useSyncExternalStore(subscribeGuideSurface, () => acceptsPaneKeys(guideSurface()), () => false) && !!activeKey;
  const direction = split && limits[split] !== null ? split : undefined;
  const active = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    if (!host) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const next = window.matchMedia(RECORD_PHONE_MEDIA).matches ? paneLimits(0, 0) : paneLimits(width / rem, height / rem);
      setLimits((current) => current.vertical === next.vertical && current.horizontal === next.horizontal ? current : next);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [host]);

  useLayoutEffect(() => {
    if (!direction) return;
    useRecordLayout.setState({ tabScope: "focusedPane" });
    return () => { useRecordLayout.setState({ tabScope: "all" }); };
  }, [direction]);

  useLayoutEffect(() => {
    const previous = active.current;
    active.current = activeKey;
    if (!host || !previous || !activeKey || previous === activeKey) return;
    const target = host.querySelector<HTMLElement>(':scope > [role="tabpanel"][data-state="active"]:not([hidden])');
    const focused = document.activeElement;
    if (target && !target.contains(focused) && (focused === document.body || host.contains(focused))) {
      focusRecordPane(target);
    }
  }, [activeKey, host]);

  useEffect(() => {
    if (!keysAllowed || !host) return;
    return registerActions(paneBindings(useWorkspace.getState(), limits, !!direction));
  }, [keysAllowed, host, limits, direction]);

  return { host, setHost, limits, direction };
}

function shortcutTitle(action: string) {
  const keys = keysFor(action);
  return keys ? `${keybindingLabel(action)} (${keys})` : keybindingLabel(action);
}

export function RecordPaneButtons({ limits, direction }: { limits: PaneLimits; direction?: RecordPaneDirection }) {
  return (["vertical", "horizontal"] as const).map((value) => {
    if (limits[value] === null) return null;
    const action = value === "vertical" ? "split_vertical" : "split_horizontal";
    const pressed = direction === value;
    return (
      <Button
        key={value}
        type="button"
        variant="ghost"
        size="icon-sm"
        className="aria-pressed:bg-bufferline-active aria-pressed:text-bufferline-active-foreground"
        aria-label={keybindingLabel(action)}
        title={pressed ? tr("record-pane-close-split") : shortcutTitle(action)}
        aria-pressed={pressed}
        onClick={(event) => {
          event.currentTarget.blur();
          pressPaneButton(useWorkspace.getState(), value, direction);
        }}
      >
        {value === "vertical" ? <Columns2 /> : <Rows2 />}
      </Button>
    );
  });
}

export function RecordPaneHeader({ buffer, label, active }: { buffer: RecordBuffer; label: string; active: boolean }) {
  const status = recordTabStatus(buffer);
  const message = status === "saving" ? tr("record-buffer-saving")
    : status === "error" ? tr("record-buffer-save-failed")
    : status === "dirty" || buffer.kept.length ? tr("record-buffer-unsaved") : null;

  return (
    <div className="record-pane-header flex shrink-0 items-center gap-2 border-b px-2 py-0.5 text-xs" data-focused={active}>
      <span className="min-w-0 flex-1 truncate font-medium" title={`${buffer.profile}/${label}`}>{label}</span>
      {message && <span className="truncate font-medium" title={buffer.saveError || message}>{message}</span>}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`${tr("keybindings-action-close-pane")} · ${label}`}
        title={shortcutTitle("close_pane")}
        onClick={() => {
          const workspace = useWorkspace.getState();
          if (workspace.activeRecordBufferKey !== buffer.key) workspace.activateRecordBuffer(buffer.key);
          workspace.closeRecordPane();
        }}
      >
        <X />
      </Button>
    </div>
  );
}

type RecordPanesProps = {
  setHost: (host: HTMLDivElement | null) => void;
  direction?: RecordPaneDirection;
  limits: PaneLimits;
  children: ReactNode;
};

export function RecordPanes({ setHost, direction, limits, children }: RecordPanesProps) {
  const [size, setSize] = useState({ vertical: 50, horizontal: 50 });
  const minimum = direction ? limits[direction] ?? 0 : 0;
  const percent = direction ? panePercent(size[direction], minimum) : 50;
  const tracks = `minmax(0, ${percent}fr) 0.5rem minmax(0, ${100 - percent}fr)`;
  const vertical = direction === "vertical";

  function resize(value: number) {
    if (!direction) return;
    const next = panePercent(value, minimum);
    setSize((current) => current[direction] === next ? current : { ...current, [direction]: next });
  }

  return (
    <div
      ref={setHost}
      className="record-panes min-h-0 min-w-0 flex-1"
      data-split={direction}
      style={direction ? (vertical ? { gridTemplateColumns: tracks } : { gridTemplateRows: tracks }) : undefined}
    >
      {children}
      {direction && (
        <div
          role="separator"
          tabIndex={0}
          className="record-pane-divider"
          aria-label={tr("record-pane-resize")}
          title={tr("record-pane-resize")}
          aria-orientation={direction}
          aria-valuemin={minimum}
          aria-valuemax={100 - minimum}
          aria-valuenow={percent}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
            const extent = vertical ? bounds.width : bounds.height;
            const offset = vertical ? event.clientX - bounds.left : event.clientY - bounds.top;
            const divider = vertical ? event.currentTarget.offsetWidth : event.currentTarget.offsetHeight;
            if (extent > divider) resize(100 * (offset - divider / 2) / (extent - divider));
          }}
          onDoubleClick={() => resize(50)}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
            const next = resizeKey(direction, event.key, percent, minimum);
            if (next === undefined) return;
            event.preventDefault();
            event.stopPropagation();
            resize(next);
          }}
        />
      )}
    </div>
  );
}
