export function guardPageInput(target: EventTarget, visible: () => boolean) {
  const controller = new AbortController();
  function block(event: Event) {
    if (!visible()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  for (const type of [
    "keydown", "keypress", "keyup", "beforeinput", "cut", "paste", "drop",
    "pointerdown", "mousedown", "click", "auxclick", "dblclick", "contextmenu",
  ]) {
    target.addEventListener(type, block, { capture: true, signal: controller.signal });
  }
  return () => controller.abort();
}
