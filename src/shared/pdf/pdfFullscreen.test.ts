import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadSource } from "../test/loadSource.ts";
import { fitScale, renderPage } from "./renderPage.ts";

const { PdfFullscreenButton, FullscreenPages, goToPage, loadPdf } = loadSource("shared/pdf/PdfFullscreenButton") as typeof import("./PdfFullscreenButton");
const { translate } = loadSource("i18n") as typeof import("../../i18n");

test("every inline PDF viewer offers fullscreen", () => {
  const root = resolve(import.meta.dirname, "../..");
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith(".tsx") || file.endsWith("PdfFullscreenButton.tsx")) continue;
    const source = readFileSync(resolve(root, file), "utf8");
    if (/application\/pdf/.test(source) && /<(object|iframe|embed)\b/.test(source)) {
      assert.match(source, /<PdfFullscreenButton\b/, file);
    }
  }
});

test("PDFs and drafts offer a labelled fullscreen button only with content", () => {
  for (const source of [{ url: "blob:invoice" }, { pages: ["blob:draft"] }]) {
    const html = renderToStaticMarkup(createElement(PdfFullscreenButton, { source }));
    assert.ok(html.includes(`aria-label="${translate("pdf-fullscreen")}"`));
    assert.match(html, /aria-haspopup="dialog"/);
    assert.doesNotMatch(html, /<canvas|<img|<object/);
  }
  for (const source of [{ url: "" }, { pages: [] }]) {
    assert.equal(renderToStaticMarkup(createElement(PdfFullscreenButton, { source })), "");
  }
});

test("fullscreen drafts fit the original images and reserve a scroll position for every page", () => {
  const pages = ["blob:first", "blob:second", "blob:third", "blob:last"];
  const html = renderToStaticMarkup(createElement(FullscreenPages, { source: { pages } }));
  assert.equal(html.match(/snap-start/g)?.length, pages.length);
  assert.match(html, /focus-visible:outline-ring/);
  assert.match(html, /<img [^>]*src="blob:first"[^>]*object-contain/);
  assert.match(html, /<img [^>]*src="blob:second"/);
  assert.doesNotMatch(html, /blob:third|blob:last|<canvas|<object|download/);
  assert.ok(html.includes(`aria-label="${translate("gui-next")}"`));
});

test("page navigation returns keyboard focus to the scroll region", () => {
  let focused = false;
  const viewport = { clientHeight: 640, scrollTop: 0, focus() { focused = true; } };
  goToPage(viewport, 2);
  assert.equal(viewport.scrollTop, 1280);
  assert.ok(focused);
});

test("only a failed active document load requests the embedded viewer", async () => {
  const results: (PDFDocumentProxy | null)[] = [];
  let destroyed = 0;
  const library = Promise.resolve({
    openPdf(url: string) {
      return {
        promise: Promise.reject(new Error(url)),
        async destroy() { destroyed++; },
      };
    },
  });
  const closeFirst = loadPdf("blob:old", pdf => results.push(pdf), library);
  await library;
  closeFirst();
  const closeSecond = loadPdf("blob:current", pdf => results.push(pdf), library);
  await new Promise<void>(resolve => setImmediate(resolve));
  closeSecond();
  assert.deepEqual(results, [null]);
  assert.equal(destroyed, 2);
});

test("fullscreen PDF pages fill the limiting edge without cropping in either orientation", () => {
  for (const page of [{ width: 595, height: 842 }, { width: 842, height: 595 }]) {
    for (const [width, height] of [[1920, 1080], [400, 850], [900, 900]]) {
      for (const ratio of [1, 2]) {
        const scale = fitScale(page, width, height, ratio);
        const x = page.width * scale / ratio;
        const y = page.height * scale / ratio;
        assert.ok(x <= width + 0.001 && y <= height + 0.001);
        assert.ok(Math.abs(width - x) < 0.001 || Math.abs(height - y) < 0.001);
      }
    }
  }
  assert.equal(fitScale({ width: 1000, height: 1000 }, 4000, 4000, 3), 4);
});

test("resizing and closing cancel stale PDF renders without reporting a failure", async (t) => {
  function install(name: string, value: unknown) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  let resize: (width: number, height: number) => Promise<void>;
  let disconnected = false;
  install("window", { devicePixelRatio: 2 });
  install("ResizeObserver", class {
    constructor(notify: (entries: { contentRect: { width: number; height: number } }[]) => Promise<void>) {
      resize = (width, height) => notify([{ contentRect: { width, height } }]);
    }
    observe() {}
    disconnect() { disconnected = true; }
  });
  let cancellations = 0;
  let errors = 0;
  let cleaned = false;
  const pdf = {
    async getPage() {
      return {
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
        render() {
          let cancel: () => void;
          const promise = new Promise<void>((_, reject) => {
            cancel = () => { cancellations++; reject(new Error("cancelled")); };
          });
          return { promise, cancel: cancel! };
        },
        cleanup() { cleaned = true; },
      };
    },
  } as unknown as PDFDocumentProxy;
  const canvas = {} as HTMLCanvasElement;
  const close = renderPage(pdf, 1, canvas, () => { errors++; });
  await Promise.resolve();
  const first = resize!(1200, 800);
  assert.deepEqual([canvas.width, canvas.height], [1200, 1600]);
  const second = resize!(300, 500);
  assert.deepEqual([canvas.width, canvas.height], [600, 800]);
  await first;
  close();
  await second;
  assert.equal(cancellations, 2);
  assert.equal(errors, 0);
  assert.ok(cleaned && disconnected);
});
